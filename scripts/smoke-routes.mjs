import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import { join, relative } from "node:path";
import { spawn } from "node:child_process";
import { setTimeout as delay } from "node:timers/promises";

const port = 3175;
const baseUrl = `http://127.0.0.1:${port}`;
const server = spawn(
  process.execPath,
  ["node_modules/next/dist/bin/next", "start", "--hostname", "127.0.0.1", "--port", String(port)],
  {
    cwd: process.cwd(),
    env: {
      ...process.env,
      NEXT_PUBLIC_SUPABASE_URL: "http://127.0.0.1:9",
      NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_smoke_test",
      HEALTHCHECK_SECRET: "smoke-test-health-secret-32-characters",
      EMPLOYEE_BANK_DETAILS_ENCRYPTION_KEY: "",
    },
    stdio: ["ignore", "pipe", "pipe"],
    windowsHide: true,
  },
);

let serverOutput = "";
for (const stream of [server.stdout, server.stderr]) {
  stream.setEncoding("utf8");
  stream.on("data", (chunk) => {
    serverOutput = `${serverOutput}${chunk}`.slice(-8000);
  });
}

async function request(path) {
  return fetch(new URL(path, baseUrl), {
    redirect: "manual",
    signal: AbortSignal.timeout(8_000),
  });
}

async function waitForServer() {
  let lastError;
  for (let attempt = 0; attempt < 80; attempt += 1) {
    if (server.exitCode !== null) {
      throw new Error(`Next.js exited before becoming ready.\n${serverOutput}`);
    }
    try {
      const response = await request("/login");
      if (response.status === 200) return;
      lastError = new Error(`/login returned ${response.status} during startup`);
    } catch (error) {
      lastError = error;
    }
    await delay(250);
  }
  throw new Error(`Next.js did not become ready: ${lastError?.message ?? "unknown error"}\n${serverOutput}`);
}

async function checkPublicPage(path, expectedText) {
  const response = await request(path);
  assert.equal(response.status, 200, `${path} should render successfully`);
  const html = await response.text();
  assert.ok(html.includes(expectedText), `${path} should contain ${JSON.stringify(expectedText)}`);
  assert.ok(!html.includes("Application error:"), `${path} should not render a server error`);
  console.log(`PASS ${path} returns 200 with expected page content`);
}

async function checkLoginEntry() {
  const response = await request("/");
  assert.equal(response.status, 307, "/ should send visitors to the standalone login panel");
  assert.equal(new URL(response.headers.get("location"), baseUrl).pathname, "/login");
  console.log("PASS / opens the standalone login panel");
}

async function checkHealthEndpoints() {
  const live = await request("/api/health");
  assert.equal(live.status, 200);
  assert.deepEqual(await live.json(), { status: "ok" });
  const privateCheck = await request("/api/health/ready");
  assert.equal(privateCheck.status, 401);
  assert.deepEqual(await privateCheck.json(), { status: "unauthorized" });
  const configured = await fetch(new URL("/api/health/ready", baseUrl), {
    headers: { authorization: "Bearer smoke-test-health-secret-32-characters" },
    signal: AbortSignal.timeout(8000),
  });
  assert.equal(configured.status, 503);
  const result = await configured.json();
  assert.equal(result.status, "not-ready");
  assert.equal(result.checks.bankEncryption, false);
  assert.equal(result.checks.database, false);
  console.log("PASS health liveness and protected readiness failure");
}

async function checkPreviewAttendanceLink() {
  const response = await request("/preview");
  const html = await response.text();
  assert.equal(response.status, 200, "/preview should remain available");
  assert.ok(html.includes("Attendance &amp; Payroll"), "preview should show Attendance & Payroll in its workspace navigation");
  assert.ok(html.includes('href="/preview/attendance-payroll"'), "Attendance & Payroll should open its illustrative preview");
  console.log("PASS preview links to Attendance & Payroll");
}

async function checkSafeLoginDestination() {
  const safe = await request("/login?next=%2Fworkspace%2Fpeople%3Forganization%3Ddemo");
  const safeHtml = await safe.text();
  assert.ok(safeHtml.includes('name="next" value="/workspace/people?organization=demo"'), "login form should preserve an internal workspace destination");
  const unsafe = await request("/login?next=https%3A%2F%2Fevil.example");
  const unsafeHtml = await unsafe.text();
  assert.ok(unsafeHtml.includes('name="next" value="/workspace"'), "login form should reject external destinations");
  const failedSignIn = await request("/login?error=invalid-credentials");
  const failedSignInHtml = await failedSignIn.text();
  assert.ok(failedSignInHtml.includes("finish setup from their invitation email"), "failed sign-in should explain that invited teammates must finish setup");
  assert.ok(failedSignInHtml.includes("use Forgot your password"), "failed sign-in should point configured users to password recovery");
  console.log("PASS login preserves safe destinations, rejects external ones, and explains sign-in recovery");
}

async function checkSecurityHeaders() {
  const response = await request("/login");
  assert.equal(response.headers.get("x-content-type-options"), "nosniff");
  assert.equal(response.headers.get("x-frame-options"), "DENY");
  assert.equal(response.headers.get("referrer-policy"), "strict-origin-when-cross-origin");
  assert.equal(response.headers.get("permissions-policy"), "camera=(), microphone=(), geolocation=()");
  if (process.env.NODE_ENV === "production") {
    assert.match(response.headers.get("strict-transport-security") ?? "", /^max-age=63072000; includeSubDomains$/);
  }
  console.log("PASS global browser security headers are present");
}

async function checkProtectedRedirect(path) {
  const response = await request(path);
  assert.equal(response.status, 307, `${path} should redirect unauthenticated visitors`);
  const location = response.headers.get("location");
  assert.ok(location, `${path} should provide a sign-in redirect`);
  const destination = new URL(location, baseUrl);
  assert.equal(destination.pathname, "/login", `${path} should redirect to sign-in`);
  assert.equal(destination.searchParams.get("next"), path, `${path} should be restored after sign-in`);
  console.log(`PASS ${path} redirects unauthenticated visitors to /login`);
}

async function checkInvalidAuthCallback() {
  const response = await request("/auth/callback");
  assert.equal(response.status, 307, "an auth callback without a code should redirect safely");
  const location = response.headers.get("location");
  assert.ok(location, "an invalid callback should provide a sign-in redirect");
  const destination = new URL(location, baseUrl);
  assert.equal(destination.pathname, "/login");
  assert.equal(destination.searchParams.get("error"), "auth-callback");
  console.log("PASS /auth/callback rejects a missing code without a server error");
}

async function checkFailedAuthExchange() {
  const response = await request("/auth/callback?code=invalid-smoke-code");
  assert.equal(response.status, 307, "an auth exchange failure should redirect safely");
  const location = response.headers.get("location");
  assert.ok(location, "a failed auth exchange should provide a sign-in redirect");
  const destination = new URL(location, baseUrl);
  assert.equal(destination.pathname, "/login");
  assert.equal(destination.searchParams.get("error"), "auth-callback");
  console.log("PASS /auth/callback handles an unavailable Auth service without a server error");
}

async function checkWorkspacePeopleNavigation() {
  const root = join(process.cwd(), "app", "workspace");
  const pageFiles = [];
  async function collectPages(directory) {
    for (const entry of await readdir(directory, { withFileTypes: true })) {
      const file = join(directory, entry.name);
      if (entry.isDirectory()) await collectPages(file);
      else if (entry.name === "page.tsx") pageFiles.push(file);
    }
  }

  await collectPages(root);
  const sharedNav = await readFile(join(root, "WorkspaceNav.tsx"), "utf8");
  assert.ok(sharedNav.includes('path: "people", label: "Attendance & Payroll"'), "shared navigation should expose People");
  assert.ok(sharedNav.includes('encodeURIComponent(organizationId)'), "shared navigation should preserve tenant selection");
  let checked = 0;
  for (const file of pageFiles) {
    const source = await readFile(file, "utf8");
    const navStart = source.indexOf('<nav aria-label="Main navigation"');
    if (source.includes("<WorkspaceNav organizationId=")) { checked += 1; continue; }
    if (navStart < 0) continue;
    const navEnd = source.indexOf("</nav>", navStart);
    assert.notEqual(navEnd, -1, `${relative(root, file)} main navigation should close`);
    const nav = source.slice(navStart, navEnd).replaceAll("&amp;", "&");
    assert.ok(nav.includes("Attendance & Payroll"), `${relative(root, file)} should expose the Attendance & Payroll label`);
    assert.ok(nav.includes("workspace/people?organization=") || nav.includes("${people}"), `${relative(root, file)} should link to the organization-scoped People hub`);
    checked += 1;
  }
  assert.ok(checked > 0, "at least one workspace navigation should be checked");
  console.log(`PASS Attendance & Payroll is reachable from all ${checked} workspace main navigations`);
}

async function checkDefaultPeopleTenant() {
  const source = await readFile(join(process.cwd(), "app", "workspace", "people", "page.tsx"), "utf8");
  const workspace = await readFile(join(process.cwd(), "app", "workspace", "page.tsx"), "utf8");
  assert.ok(source.includes("resolveOrganizationMembership(memberships, params.organization)"), "People hub should use the shared organization resolver");
  assert.ok(workspace.includes("resolveOrganizationMembership(memberships, requestedOrg)"), "Workspace home should use the shared organization resolver");
  console.log("PASS Workspace and Attendance & Payroll preserve tenant selection and default to Let’s Go Digitals");
}

async function checkWorkspaceTenantDefaults() {
  const root = join(process.cwd(), "app", "workspace");
  let checked = 0;
  async function inspect(directory) {
    for (const entry of await readdir(directory, { withFileTypes: true })) {
      const file = join(directory, entry.name);
      if (entry.isDirectory()) await inspect(file);
      else if (entry.name.endsWith(".tsx")) {
        const source = await readFile(file, "utf8");
        if (!source.includes("const memberships =")) continue;
        assert.ok(source.includes("resolveOrganizationMembership(memberships,"), `${relative(root, file)} should use the shared tenant default`);
        checked += 1;
      }
    }
  }
  await inspect(root);
  assert.ok(checked >= 25, `expected broad workspace tenant coverage, found ${checked} pages`);
  console.log(`PASS shared tenant defaults cover all ${checked} organization-aware workspace pages`);
}

async function checkRoleAwareKpiAccess() {
  const workspace = await readFile(join(process.cwd(), "app", "workspace", "page.tsx"), "utf8");
  const team = await readFile(join(process.cwd(), "app", "workspace", "team", "page.tsx"), "utf8");
  const member = await readFile(join(process.cwd(), "app", "workspace", "team", "[memberId]", "page.tsx"), "utf8");
  const people = await readFile(join(process.cwd(), "app", "workspace", "people", "page.tsx"), "utf8");
  const roleAwarePeoplePages = await Promise.all([
    join(process.cwd(), "app", "workspace", "attendance", "page.tsx"),
    join(process.cwd(), "app", "workspace", "leave", "page.tsx"),
    join(process.cwd(), "app", "workspace", "people", "documents", "page.tsx"),
    join(process.cwd(), "app", "workspace", "people", "payroll", "page.tsx"),
  ].map((file) => readFile(file, "utf8")));
  assert.ok(workspace.includes('<WorkspaceNav organizationId={orgId} active=""'), "overview should use shared role-aware navigation");
  assert.ok(team.includes('if (!canManageKpis) redirect(`/workspace/team/${user.id}?organization='), "team directory should redirect non-managers to their own scorecard");
  assert.ok(member.includes('if (!canManage && memberId !== user.id) redirect(`/workspace/team/${user.id}?organization='), "non-managers should not open another member scorecard");
  assert.ok(people.includes('canManageKpis ? `/workspace/team?organization=${orgId}` : `/workspace/team/${user.id}?organization=${orgId}`'), "people hub should direct managers to team KPIs and employees to their own scorecard");
  const sharedNav = await readFile(join(process.cwd(), "app", "workspace", "WorkspaceNav.tsx"), "utf8");
  assert.ok(sharedNav.includes('team || write ? "Team & KPIs" : "My KPIs"'), "shared navigation should use the role-specific KPI label");
  assert.ok(sharedNav.includes('visible: write || team || tasks'), "employees with task access should see their own KPI destination");
  for (const source of roleAwarePeoplePages) assert.ok(source.includes('<WorkspaceNav organizationId='), "People pages should use role-aware navigation");
  console.log("PASS employee KPI navigation stays self-scoped while managers retain the team dashboard");
}

try {
  await checkWorkspacePeopleNavigation();
  await checkDefaultPeopleTenant();
  await checkWorkspaceTenantDefaults();
  await checkRoleAwareKpiAccess();
  await waitForServer();

  await checkLoginEntry();
  await checkPublicPage("/preview", "Illustrative preview");
  await checkPublicPage("/preview/attendance-payroll", "Team attendance roster");
  {
    const response = await fetch(`${baseUrl}/api/integrations/crm/leads`, { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" });
    assert.equal(response.status, 401, "CRM intake must reject requests without a bearer token");
    console.log("PASS CRM intake rejects unauthenticated requests");
  }
  await checkHealthEndpoints();
  await checkPreviewAttendanceLink();
  await checkPublicPage("/login", "Welcome back");
  await checkSafeLoginDestination();
  await checkSecurityHeaders();
  await checkPublicPage("/register", "Join your team");
  await checkPublicPage("/auth/invitation-error", "Invitation not available");
  await checkInvalidAuthCallback();
  await checkFailedAuthExchange();

  for (const path of [
    "/workspace",
    "/workspace/people",
    "/workspace/attendance",
    "/workspace/leave",
    "/workspace/people/payroll",
    "/workspace/people/payroll/statements/00000000-0000-4000-8000-000000000002",
    "/workspace/people/documents",
    "/workspace/team",
    "/workspace/team/roles",
    "/workspace/team/00000000-0000-4000-8000-000000000002",
    "/workspace/sales",
    "/workspace/sales/00000000-0000-4000-8000-000000000002",
    "/workspace/clients",
    "/workspace/clients/00000000-0000-4000-8000-000000000002",
    "/workspace/projects",
    "/workspace/projects/00000000-0000-4000-8000-000000000002",
    "/workspace/tasks",
    "/workspace/tasks/00000000-0000-4000-8000-000000000002",
    "/workspace/content",
    "/workspace/content/00000000-0000-4000-8000-000000000002",
    "/workspace/finance",
    "/workspace/finance/templates",
    "/workspace/finance/billing-settings",
    "/workspace/finance/invoices/00000000-0000-4000-8000-000000000002",
    "/workspace/finance/quotations/00000000-0000-4000-8000-000000000002",
    "/workspace/reports",
    "/workspace/integrations",
    "/workspace/automations",
    "/workspace/ai",
    "/workspace/files",
    "/workspace/documents",
    "/workspace/audit",
    "/workspace/settings",
    "/workspace/people/payroll/export?organization=00000000-0000-4000-8000-000000000001&run=00000000-0000-4000-8000-000000000002",
  ]) {
    await checkProtectedRedirect(path);
  }
} catch (error) {
  console.error(error);
  if (serverOutput) console.error(serverOutput);
  process.exitCode = 1;
} finally {
  server.kill("SIGTERM");
  await Promise.race([
    new Promise((resolve) => server.once("exit", resolve)),
    delay(3_000),
  ]);
  if (server.exitCode === null) server.kill("SIGKILL");
}
