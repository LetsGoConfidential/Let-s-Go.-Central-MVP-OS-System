import assert from "node:assert/strict";
import test from "node:test";
import { checkDeployment } from "./check-deployment.mjs";

test("checks public liveness, anonymous denial and authenticated readiness", async () => {
  const calls = [];
  const secret = "x".repeat(32);
  await checkDeployment("https://central.example.com", secret, async (url, options) => {
    calls.push([url.pathname, options.headers?.authorization]);
    if (url.pathname === "/api/health") return Response.json({ status: "ok" });
    return options.headers ? Response.json({ status: "ready" }) : Response.json({}, { status: 401 });
  });
  assert.deepEqual(calls, [["/api/health", undefined], ["/api/health/ready", undefined], ["/api/health/ready", `Bearer ${secret}`]]);
});

test("rejects insecure remote origins and failed readiness", async () => {
  await assert.rejects(checkDeployment("http://example.com", "x".repeat(32)));
  await assert.rejects(checkDeployment("https://example.com", "short"));
  await assert.rejects(checkDeployment("https://example.com", "x".repeat(32), async () => Response.json({}, { status: 503 })));
});
