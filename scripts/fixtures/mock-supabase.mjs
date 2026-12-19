import { createServer } from "node:http";

const userId = "10000000-0000-4000-8000-000000000001";
const orgId = "20000000-0000-4000-8000-000000000001";
const user = { id: userId, email: "founder@example.test", aud: "authenticated", role: "authenticated", app_metadata: {}, user_metadata: { full_name: "Test Founder" }, created_at: "2026-01-01T00:00:00Z" };
const employee = { ...user, id: "10000000-0000-4000-8000-000000000002", email: "employee@example.test", user_metadata: { full_name: "Test Employee" } };
const encode = (value) => Buffer.from(JSON.stringify(value)).toString("base64url");
const expiry = Math.floor(Date.now() / 1000) + 3600;
const tokenFor = (id) => `${encode({ alg: "HS256", typ: "JWT" })}.${encode({ sub: id, role: "authenticated", exp: expiry })}.test`;
const organization = { id: orgId, name: "Let’s Go Digitals", slug: "lets-go-digitals", timezone: "Asia/Kolkata", currency: "INR" };

// A local-only fixture for UI tests. It does not enforce production authorization.
export async function startMockSupabase() {
  const writes = [];
  const server = createServer(async (request, response) => {
    const url = new URL(request.url, "http://127.0.0.1:3177");
    const currentUser = request.headers.authorization === `Bearer ${tokenFor(employee.id)}` ? employee
      : request.headers.authorization === `Bearer ${tokenFor(user.id)}` ? user : null;
    const reply = (value, status = 200) => {
      response.writeHead(status, { "Content-Type": "application/json", "Content-Range": "0-0/0", "Cache-Control": "no-store" });
      response.end(request.method === "HEAD" ? undefined : JSON.stringify(value));
    };
    if (url.pathname === "/auth/v1/token" && request.method === "POST") {
      let body = "";
      for await (const chunk of request) body += chunk;
      const credentials = JSON.parse(body || "{}");
      const signedIn = [user, employee].find((entry) => entry.email === credentials.email);
      if (!signedIn || credentials.password !== "BrowserTestPassword123!") return reply({ message: "Invalid login credentials" }, 400);
      return reply({ access_token: tokenFor(signedIn.id), refresh_token: "fixture-refresh", token_type: "bearer", expires_in: 3600, user: signedIn });
    }
    if (url.pathname === "/auth/v1/user") return currentUser ? reply(currentUser) : reply({ message: "Invalid token" }, 401);
    if (url.pathname === "/rest/v1/rpc/has_org_permission") {
      let body = "";
      for await (const chunk of request) body += chunk;
      const { permission_key } = JSON.parse(body || "{}");
      return reply(currentUser?.id === user.id || (currentUser?.id === employee.id && permission_key === "tasks.self.update"));
    }
    if (url.pathname === "/rest/v1/rpc/my_workspace_navigation_permissions") {
      const keys = ["workspace.write", "sales.manage_own", "tasks.self.update", "team.performance.manage", "finance.manage", "organization.manage", "hr.attendance.manage", "hr.leave.manage", "hr.payroll.manage"];
      return reply(Object.fromEntries(keys.map((key) => [key, currentUser?.id === user.id || (currentUser?.id === employee.id && key === "tasks.self.update")])));
    }
    if (request.method === "POST" && ["/rest/v1/tasks", "/rest/v1/rpc/create_invoice_document_from_template", "/rest/v1/rpc/create_quotation_document_from_template"].includes(url.pathname)) {
      if (currentUser?.id !== user.id) return reply({ message: "Forbidden" }, 403);
      let body = "";
      for await (const chunk of request) body += chunk;
      writes.push({ path: url.pathname, body: JSON.parse(body) });
      return reply([], 201);
    }
    if (url.pathname.startsWith("/rest/v1/rpc/")) return reply([]);
    if (url.pathname === "/rest/v1/org_members") {
      if (url.searchParams.get("select") === "user_id,department") {
        return reply([{ user_id: user.id, department: "Management" }, { user_id: employee.id, department: "Production" }]);
      }
      const member = { organization_id: orgId, user_id: currentUser?.id ?? userId, role: currentUser?.id === employee.id ? "member" : "owner", status: "active", department: currentUser?.id === employee.id ? "Production" : "Management", organizations: organization };
      return reply(request.headers.accept?.includes("vnd.pgrst.object") ? member : [member]);
    }
    if (url.pathname === "/rest/v1/profiles") return reply([{ id: userId, full_name: "Test Founder" }, { id: employee.id, full_name: "Test Employee" }]);
    if (url.pathname === "/rest/v1/leave_requests") return reply([{ member_id: employee.id, duration: "full_day", half_day_part: null }]);
    if (url.pathname === "/rest/v1/clients") return reply([{ id: "30000000-0000-4000-8000-000000000001", name: "Sample Client", status: "active" }]);
    if (url.pathname === "/rest/v1/finance_document_templates") return reply([
      { id: "40000000-0000-4000-8000-000000000001", document_type: "invoice", name: "Standard invoice", version: 1, is_default: true, configuration: {} },
      { id: "40000000-0000-4000-8000-000000000002", document_type: "quotation", name: "Standard quotation", version: 1, is_default: true, configuration: {} },
    ]);
    if (url.pathname.startsWith("/rest/v1/")) return reply([]);
    return reply({ message: "Not found" }, 404);
  });
  await new Promise((resolve, reject) => { server.once("error", reject); server.listen(3177, "127.0.0.1", resolve); });
  return { writes, stop: () => new Promise((resolve) => server.close(resolve)) };
}
