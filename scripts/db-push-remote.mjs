import { existsSync, mkdirSync, readFileSync, readdirSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { resolve } from "node:path";

const root = process.cwd();
const envPath = resolve(root, ".env.local");
const cliHome = resolve(root, ".supabase-home");
const apply = process.argv.includes("--apply");
const env = { ...process.env };

function loadEnvFile(path) {
  if (!existsSync(path)) return;
  for (const line of readFileSync(path, "utf8").split(/\r?\n/)) {
    const match = line.match(/^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/);
    if (!match || env[match[1]] !== undefined) continue;
    let value = match[2].trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    } else {
      value = value.replace(/\s+#.*$/, "").trim();
    }
    env[match[1]] = value;
  }
}

function fail(message) {
  console.error(`Remote migration ${apply ? "apply" : "preview"} blocked: ${message}`);
  process.exit(1);
}

loadEnvFile(envPath);
const dbUri = env.SUPABASE_DB_URL?.trim();
const apiUrl = env.NEXT_PUBLIC_SUPABASE_URL?.trim();
if (!dbUri) fail("SUPABASE_DB_URL is missing from .env.local.");
if (!apiUrl) fail("NEXT_PUBLIC_SUPABASE_URL is missing from .env.local.");

let database;
let projectRef;
try {
  database = new URL(dbUri);
  projectRef = new URL(apiUrl).hostname.split(".")[0];
} catch {
  fail("The Supabase or Postgres URL is invalid.");
}
if (/^(your-|replace-with-|example)/i.test(projectRef)) {
  fail("NEXT_PUBLIC_SUPABASE_URL still contains a placeholder project reference.");
}

if (!["postgres:", "postgresql:"].includes(database.protocol) || !database.hostname) {
  fail("SUPABASE_DB_URL must be a PostgreSQL connection URI.");
}

const decodedUsername = decodeURIComponent(database.username);
const directHost = `db.${projectRef}.supabase.co`;
const isProjectDirectHost = database.hostname.toLowerCase() === directHost;
const isProjectPooler = database.hostname.toLowerCase().endsWith("pooler.supabase.com")
  && decodedUsername.endsWith(`.${projectRef}`);
if (!isProjectDirectHost && !isProjectPooler) {
  fail("The database host/user does not match the project in NEXT_PUBLIC_SUPABASE_URL.");
}

if (!database.searchParams.has("sslmode")) database.searchParams.set("sslmode", "require");
const migrations = readdirSync(resolve(root, "supabase", "migrations"))
  .filter((name) => /^\d{12}_.+\.sql$/.test(name));
if (!migrations.length) fail("No Supabase migrations were found in this checkout.");
mkdirSync(cliHome, { recursive: true });
const childEnv = { ...env, SUPABASE_HOME: cliHome, SUPABASE_NO_UPDATE_NOTIFIER: "1" };
const cliEntry = resolve(root, "node_modules", "supabase", "dist", "supabase.js");
if (!existsSync(cliEntry)) fail("The Supabase CLI is not installed. Run `pnpm install` and retry.");

function run(args) {
  const result = spawnSync(process.execPath, [cliEntry, "db", "push", ...args], {
    cwd: root,
    env: childEnv,
    encoding: "utf8",
  });
  if (result.error) fail("Could not launch the Supabase CLI. Run `pnpm install` and retry.");
  const output = `${result.stdout ?? ""}${result.stderr ?? ""}`;
  let decodedPassword = database.password;
  try { decodedPassword = decodeURIComponent(database.password); } catch {}
  const safeOutput = [dbUri, database.password, decodedPassword]
    .filter(Boolean)
    .reduce((text, secret) => text.replaceAll(secret, "[redacted]"), output);
  if (safeOutput) process.stdout.write(safeOutput);
  if (result.status !== 0) process.exit(result.status ?? 1);
}

console.log(`Target project: ${projectRef}`);
console.log(`Migration files in this checkout: ${migrations.length}`);
if (apply) {
  console.log("Reviewing pending migrations before apply…");
  run(["--dry-run", `--remote=${database.toString()}`]);
  console.log("Applying the reviewed migrations to the hosted project…");
  run(["--yes", `--remote=${database.toString()}`]);
} else {
  console.log("Preview only. Add -- --apply after reviewing this output to apply migrations.");
  run(["--dry-run", `--remote=${database.toString()}`]);
}
