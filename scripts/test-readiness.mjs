import assert from "node:assert/strict";
import test from "node:test";
import { authorizedHealthCheck, evaluateReadiness, readinessConfiguration, validEncryptionKey } from "../lib/health/readiness.mjs";

const secret = "a".repeat(32);
const key = Buffer.alloc(32, 7).toString("base64");
const production = {
  NODE_ENV: "production",
  NEXT_PUBLIC_SITE_URL: "https://central.example.com",
  NEXT_PUBLIC_SUPABASE_URL: "https://project.supabase.co",
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_example",
  SUPABASE_SERVICE_ROLE_KEY: "secret-server-key",
  AUTOMATION_WORKER_SECRET: secret,
  EMPLOYEE_BANK_DETAILS_ENCRYPTION_KEY: key,
};

test("monitor authentication fails closed", () => {
  assert.equal(authorizedHealthCheck(`Bearer ${secret}`, secret), true);
  for (const header of [null, "", secret, "Bearer wrong", `Bearer ${secret}x`]) {
    assert.equal(authorizedHealthCheck(header, secret), false);
  }
  assert.equal(authorizedHealthCheck("Bearer short", "short"), false);
  assert.equal(authorizedHealthCheck("Bearer undefined", undefined), false);
});

test("encryption key requires canonical base64 of exactly 32 bytes", () => {
  assert.equal(validEncryptionKey(key), true);
  for (const value of [undefined, "", key.slice(0, -1), "a".repeat(32), Buffer.alloc(16).toString("base64")]) {
    assert.equal(validEncryptionKey(value), false);
  }
});

test("production configuration rejects missing secrets and local site URLs", () => {
  assert.ok(Object.values(readinessConfiguration(production)).every(Boolean));
  const checks = readinessConfiguration({ ...production, NEXT_PUBLIC_SITE_URL: "http://localhost:3000", SUPABASE_SERVICE_ROLE_KEY: "your-service-role-key", AUTOMATION_WORKER_SECRET: "short" });
  assert.equal(checks.siteUrl, false);
  assert.equal(checks.serviceRoleKey, false);
  assert.equal(checks.workerSecret, false);
  assert.equal(readinessConfiguration({ ...production, NEXT_PUBLIC_SUPABASE_URL: "http://localhost:54321" }).supabaseUrl, false);
});

test("local development may use local HTTP services", () => {
  const checks = readinessConfiguration({ ...production, NODE_ENV: "development", NEXT_PUBLIC_SITE_URL: "http://localhost:3000", NEXT_PUBLIC_SUPABASE_URL: "http://127.0.0.1:54321" });
  assert.equal(checks.siteUrl, true);
  assert.equal(checks.supabaseUrl, true);
});

test("readiness requires a successful database check", async () => {
  assert.equal((await evaluateReadiness(production, async () => true)).ready, true);
  assert.equal((await evaluateReadiness(production, async () => false)).ready, false);
  assert.equal((await evaluateReadiness(production, async () => { throw Error("unavailable"); })).checks.database, false);
  let called = false;
  const missing = await evaluateReadiness({}, async () => { called = true; return true; });
  assert.equal(missing.ready, false);
  assert.equal(called, false);
});
