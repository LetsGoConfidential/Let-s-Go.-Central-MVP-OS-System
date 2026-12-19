import { timingSafeEqual } from "node:crypto";

function configured(value) {
  return typeof value === "string" && value.trim().length > 0 && !/^(your-|replace-with-)/i.test(value.trim());
}

export function validEncryptionKey(value) {
  if (!configured(value)) return false;
  const key = Buffer.from(value, "base64");
  return key.length === 32 && key.toString("base64") === value;
}

export function authorizedHealthCheck(header, secret) {
  if (!configured(secret) || secret.length < 32 || typeof header !== "string") return false;
  const expected = Buffer.from(`Bearer ${secret}`);
  const actual = Buffer.from(header);
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

export function readinessConfiguration(env) {
  let site = false;
  let supabase = false;
  try {
    const url = new URL(env.NEXT_PUBLIC_SITE_URL ?? "");
    const local = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
    site = !url.username && !url.password && (url.protocol === "https:" && !local || env.NODE_ENV !== "production" && local && url.protocol === "http:");
  } catch {}
  try {
    const url = new URL(env.NEXT_PUBLIC_SUPABASE_URL ?? "");
    supabase = url.protocol === "https:" && !url.username && !url.password;
    if (env.NODE_ENV !== "production" && url.protocol === "http:" && ["localhost", "127.0.0.1"].includes(url.hostname)) supabase = true;
  } catch {}
  return {
    siteUrl: site,
    supabaseUrl: supabase,
    publishableKey: configured(env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY),
    serviceRoleKey: configured(env.SUPABASE_SERVICE_ROLE_KEY),
    workerSecret: configured(env.AUTOMATION_WORKER_SECRET) && env.AUTOMATION_WORKER_SECRET.length >= 32,
    bankEncryption: validEncryptionKey(env.EMPLOYEE_BANK_DETAILS_ENCRYPTION_KEY),
  };
}

export async function evaluateReadiness(env, checkDatabase) {
  const configuration = readinessConfiguration(env);
  let database = false;
  if (Object.values(configuration).every(Boolean)) {
    try { database = Boolean(await checkDatabase()); }
    catch { database = false; }
  }
  return { ready: database && Object.values(configuration).every(Boolean), checks: { ...configuration, database } };
}
