import { pathToFileURL } from "node:url";

export async function checkDeployment(baseUrl, secret, fetcher = fetch) {
  const base = new URL(baseUrl);
  if (base.username || base.password || base.search || base.hash ||
      (base.protocol !== "https:" && !(base.protocol === "http:" && ["localhost", "127.0.0.1"].includes(base.hostname)))) {
    throw new Error("Use an HTTPS deployment origin or local HTTP.");
  }
  if (!secret || secret.length < 32) throw new Error("Set HEALTHCHECK_SECRET to at least 32 characters.");
  const options = { redirect: "error", cache: "no-store", signal: AbortSignal.timeout(10000) };
  const live = await fetcher(new URL("/api/health", base), options);
  if (live.status !== 200 || (await live.json()).status !== "ok") throw new Error("Liveness check failed.");
  const denied = await fetcher(new URL("/api/health/ready", base), options);
  if (denied.status !== 401) throw new Error("Readiness endpoint did not reject anonymous access.");
  const ready = await fetcher(new URL("/api/health/ready", base), {
    ...options, signal: AbortSignal.timeout(10000), headers: { authorization: `Bearer ${secret}` },
  });
  if (ready.status !== 200 || (await ready.json()).status !== "ready") throw new Error("Readiness check failed.");
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    await checkDeployment(process.env.DEPLOYMENT_URL, process.env.HEALTHCHECK_SECRET);
    console.log("Deployment liveness, access protection and readiness passed.");
  } catch {
    console.error("Deployment verification failed. Check DEPLOYMENT_URL, HEALTHCHECK_SECRET and the readiness response securely.");
    process.exitCode = 1;
  }
}
