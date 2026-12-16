import { Activity, BarChart3, Bot, CalendarClock, FileText, ListTodo, Settings2, Users, WalletCards } from "lucide-react";
import { createClient } from "@/lib/supabase/server";

export async function WorkspaceNav({ organizationId, active }: { organizationId: string; active: string }) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return null;
  const [{ data: member }, { data: rawPermissions }] = await Promise.all([
    supabase.from("org_members").select("role,department,title").eq("organization_id", organizationId).eq("user_id", user.id).eq("status", "active").maybeSingle(),
    supabase.rpc("my_workspace_navigation_permissions", { target_org: organizationId }),
  ]);
  if (!member) return null;
  const permissions = rawPermissions && typeof rawPermissions === "object" && !Array.isArray(rawPermissions) ? rawPermissions : {};
  const write = permissions["workspace.write"] === true, sales = permissions["sales.manage_own"] === true;
  const tasks = permissions["tasks.self.update"] === true, team = permissions["team.performance.manage"] === true;
  const finance = permissions["finance.manage"] === true, organization = permissions["organization.manage"] === true;
  const attendance = permissions["hr.attendance.manage"] === true, leave = permissions["hr.leave.manage"] === true, payroll = permissions["hr.payroll.manage"] === true;
  const department = `${member.department ?? ""} ${member.title ?? ""}`.toLowerCase();
  const creative = ["production", "editor", "editing", "graphic", "design", "concept", "creative", "strategy"].some((label) => department.includes(label));
  const links = [
    { path: "", label: "Overview", icon: Activity, visible: true },
    { path: "sales", label: write ? "Sales & CRM" : "My sales pipeline", icon: Activity, visible: write || sales || department.includes("sales") },
    { path: "clients", label: "Clients", icon: Users, visible: write },
    { path: "projects", label: "Projects", icon: FileText, visible: write },
    { path: "content", label: write ? "Content" : "My content queue", icon: CalendarClock, visible: write || creative },
    { path: "tasks", label: write ? "Tasks" : "My tasks", icon: ListTodo, visible: write || tasks },
    { path: "people", label: "Attendance & Payroll", icon: CalendarClock, visible: true },
    { path: "team", label: team || write ? "Team & KPIs" : "My KPIs", icon: Users, visible: write || team || tasks },
    { path: "finance", label: "Finance", icon: WalletCards, visible: finance },
    { path: "audit", label: "Audit history", icon: Activity, visible: organization || attendance || leave || payroll },
    { path: "documents", label: "Documents & Reports", icon: BarChart3, visible: write },
    { path: "reports", label: "Reports", icon: BarChart3, visible: write || team },
    { path: "integrations", label: "Integrations", icon: Users, visible: write },
    { path: "automations", label: "Automations", icon: Activity, visible: write },
    { path: "ai", label: "AI Command Center", icon: Bot, visible: write },
    { path: "settings", label: "Workspace settings", icon: Settings2, visible: organization },
  ];
  const selected = ["attendance", "leave"].includes(active) ? "people" : active === "files" ? "documents" : active;
  return <nav aria-label="Main navigation">{links.filter((link) => link.visible).map(({ path, label, icon: Icon }) =>
    <a key={path} className={`nav-link${selected === path ? " active" : ""}`} aria-current={selected === path ? "page" : undefined}
      href={`/workspace${path ? `/${path}` : ""}?organization=${encodeURIComponent(organizationId)}`}><Icon size={17}/><span>{label}</span></a>
  )}</nav>;
}
