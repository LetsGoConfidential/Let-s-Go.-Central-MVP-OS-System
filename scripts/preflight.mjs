import { existsSync, readFileSync, readdirSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { extname, resolve } from "node:path";

const root = process.cwd();
const envPath = resolve(root, ".env.local");
const required = [
  "NEXT_PUBLIC_SUPABASE_URL",
  "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY",
  "NEXT_PUBLIC_SITE_URL",
  "SUPABASE_DB_URL",
  "SUPABASE_SERVICE_ROLE_KEY",
  "AUTOMATION_WORKER_SECRET",
];
const placeholderPattern = /^(your-|replace-with-|changeme|example$)/i;
const values = new Map();

function parseEnv(source) {
  for (const line of source.split(/\r?\n/)) {
    const match = line.match(/^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/);
    if (!match) continue;
    let value = match[2].trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    } else {
      value = value.replace(/\s+#.*$/, "").trim();
    }
    values.set(match[1], value);
  }
}

function report(label, ok, detail, requiredCheck = true) {
  console.log(`${ok ? "PASS" : "BLOCK"}  ${label}${detail ? ` — ${detail}` : ""}`);
  if (!ok && requiredCheck) failures++;
}

function usable(name) {
  const value = values.get(name)?.trim();
  return Boolean(value && !placeholderPattern.test(value));
}

function validUrl(name) {
  if (!usable(name)) return false;
  try {
    const url = new URL(values.get(name));
    return ["http:", "https:"].includes(url.protocol)
      && Boolean(url.hostname)
      && !placeholderPattern.test(url.hostname)
      && !url.hostname.includes("your-project");
  } catch {
    return false;
  }
}

function commandAvailable(command, args, extraEnv = {}) {
  const executable = process.platform === "win32" && !extname(command) ? `${command}.exe` : command;
  const result = spawnSync(executable, args, { cwd: root, env: { ...process.env, ...extraEnv }, stdio: "ignore" });
  return !result.error && result.status === 0;
}

let failures = 0;
if (existsSync(envPath)) parseEnv(readFileSync(envPath, "utf8"));
console.log("Let’s Go Central setup preflight (secret values are never printed)");
report(".env.local exists", existsSync(envPath), existsSync(envPath) ? "loaded locally" : "copy .env.example to .env.local");

for (const name of required) {
  const valid = name === "SUPABASE_DB_URL" ? validDatabaseUrl() : name.endsWith("_URL") ? validUrl(name) : usable(name);
  const note = valid ? "configured" : "missing, blank, or still a placeholder";
  report(`${name}`, valid, note);
}

function validDatabaseUrl() {
  if (!usable("SUPABASE_DB_URL") || !validUrl("NEXT_PUBLIC_SUPABASE_URL")) return false;
  try {
    const database = new URL(values.get("SUPABASE_DB_URL"));
    const projectRef = new URL(values.get("NEXT_PUBLIC_SUPABASE_URL")).hostname.split(".")[0];
    if (!["postgres:", "postgresql:"].includes(database.protocol)) return false;
    const user = decodeURIComponent(database.username);
    return database.hostname.toLowerCase() === `db.${projectRef}.supabase.co`
      || (database.hostname.toLowerCase().endsWith("pooler.supabase.com") && user.endsWith(`.${projectRef}`));
  } catch {
    return false;
  }
}

const workerSecret = values.get("AUTOMATION_WORKER_SECRET") ?? "";
report("automation worker secret length", workerSecret.length >= 32, workerSecret.length >= 32 ? "at least 32 characters" : "use an independently generated secret of at least 32 characters");

const slackNames = ["SLACK_CLIENT_ID", "SLACK_CLIENT_SECRET", "OAUTH_STATE_SECRET", "INTEGRATION_ENCRYPTION_KEY_BASE64"];
const slackConfigured = slackNames.every(usable);
const slackStarted = slackNames.some(usable);
report("Slack OAuth configuration", slackConfigured || !slackStarted, slackConfigured ? "configured" : slackStarted ? "partial configuration; set all four server-only values" : "optional until Slack is enabled");
if (usable("OAUTH_STATE_SECRET")) report("OAuth state secret length", values.get("OAUTH_STATE_SECRET").length >= 32, "at least 32 characters");
if (usable("INTEGRATION_ENCRYPTION_KEY_BASE64")) {
  const key = Buffer.from(values.get("INTEGRATION_ENCRYPTION_KEY_BASE64"), "base64");
  const valid = key.length === 32 && key.toString("base64") === values.get("INTEGRATION_ENCRYPTION_KEY_BASE64");
  report("integration encryption key", valid, valid ? "valid base64 for 32 bytes" : "must be base64 encoding of exactly 32 random bytes");
}

const aiNames = ["OPENAI_API_KEY", "OPENAI_MODEL"];
const aiConfigured = aiNames.every(usable);
const aiStarted = aiNames.some(usable);
report("AI provider configuration", aiConfigured || !aiStarted, aiConfigured ? "configured" : aiStarted ? "partial configuration; set both server-only values" : "optional until AI is enabled");

const emailNames = ["RESEND_API_KEY", "RESEND_FROM_EMAIL"];
const emailConfigured = emailNames.every(usable);
const emailStarted = emailNames.some(usable);
report("Task email configuration", emailConfigured || !emailStarted, emailConfigured ? "configured; verify the sender with Resend" : emailStarted ? "partial configuration; set both server-only values" : "optional until task email delivery is enabled");

const migrationDir = resolve(root, "supabase", "migrations");
const migrations = existsSync(migrationDir)
  ? readdirSync(migrationDir).filter((name) => /^\d{14}_.+\.sql$/.test(name)).sort()
  : [];
const migrationVersions = migrations.map((name) => name.slice(0, 14));
const uniqueMigrationVersions = new Set(migrationVersions).size === migrationVersions.length;
const orderedMigrations = migrationVersions.every((version, index) => index === 0 || migrationVersions[index - 1] < version);
const validMigrationFiles = existsSync(migrationDir)
  && readdirSync(migrationDir).filter((name) => name.endsWith(".sql")).length === migrations.length;
const migrationsValid = migrations.length > 0 && uniqueMigrationVersions && orderedMigrations && validMigrationFiles;
report("database migrations", migrationsValid, migrationsValid ? `${migrations.length} unique, timestamped files in order` : `expected unique, ascending 14-digit timestamp files; found ${migrations.length} valid files`);
report("tenant isolation pgTAP suite", existsSync(resolve(root, "supabase", "tests", "tenant_isolation_test.sql")), "cross-tenant and read-only role checks");
const packageJson = JSON.parse(readFileSync(resolve(root, "package.json"), "utf8"));
report("database test command", packageJson.scripts?.["db:test"] === "pnpm exec supabase test db", "pnpm db:test");

const nodeMajor = Number(process.versions.node.split(".")[0]);
report("Node.js version", nodeMajor >= 20, `${process.versions.node} (20 or newer required)`);
const supabaseHome = resolve(root, ".supabase-home");
report("Supabase CLI", commandAvailable(process.execPath, [resolve(root, "node_modules", "supabase", "dist", "supabase.js"), "--version"], { SUPABASE_HOME: supabaseHome }), "required to preview and apply hosted migrations");
const dockerAvailable = commandAvailable("docker", ["info"]);
console.log(`${dockerAvailable ? "PASS" : "INFO"}  Docker-compatible runtime${dockerAvailable ? " — available" : " — needed only for the local stack and local pgTAP tests"}`);

console.log(failures ? `\n${failures} setup blocker(s) found.` : "\nPreflight passed. Continue with hosted migration preview or local Supabase setup.");
process.exitCode = failures ? 1 : 0;
