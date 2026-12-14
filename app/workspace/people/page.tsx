import { redirect } from "next/navigation";
import { CalendarClock, FileText, Gauge, WalletCards } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { PeopleSubnav } from "./PeopleSubnav";

type Membership = { organization_id: string; role: string; organizations: { name: string } | { name: string }[] | null };
const orgName = (row: Membership) => (Array.isArray(row.organizations) ? row.organizations[0] : row.organizations)?.name ?? "Agency workspace";

export default async function PeopleHub({ searchParams }: { searchParams: Promise<{ organization?: string }> }) {
  const params = await searchParams;
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const { data: rows } = await supabase.from("org_members").select("organization_id,role,organizations(name)").eq("user_id", user.id).eq("status", "active");
  const memberships = (rows ?? []) as unknown as Membership[];
  const membership = memberships.find((row) => row.organization_id === params.organization) ?? memberships[0];
  if (!membership) redirect("/workspace");
  const orgId = membership.organization_id;
  const [
    { data: canManageAttendance },
    { data: canManageLeave },
    { data: canManagePayroll },
    { data: canManageDocuments },
  ] = await Promise.all([
    supabase.rpc("has_org_permission", { target_org: orgId, permission_key: "hr.attendance.manage" }),
    supabase.rpc("has_org_permission", { target_org: orgId, permission_key: "hr.leave.manage" }),
    supabase.rpc("has_org_permission", { target_org: orgId, permission_key: "hr.payroll.manage" }),
    supabase.rpc("has_org_permission", { target_org: orgId, permission_key: "hr.documents.manage" }),
  ]);
  const cards = [
    { title: "Attendance", detail: canManageAttendance ? "Review team check-ins, shift schedules, and correction requests." : "Check in and out, see your shift, and review your own workday history.", href: `/workspace/attendance?organization=${orgId}`, icon: CalendarClock, state: "Available" },
    { title: "Leave & time off", detail: canManageLeave ? "Review requests, allocations, holidays, and accrual policies." : "Submit a leave request, check your balance, and follow its approval status.", href: `/workspace/leave?organization=${orgId}`, icon: FileText, state: "Available" },
    { title: "HR documents", detail: canManageDocuments ? "Upload contracts, manage private employee files, and choose what each employee can see." : "View HR documents shared with your account.", href: `/workspace/people/documents?organization=${orgId}`, icon: FileText, state: "Available" },
    { title: "Payroll & compensation", detail: canManagePayroll ? "Manage private compensation, salary changes, monthly draft runs, and approved statements." : "View your compensation history and approved salary statements.", href: `/workspace/people/payroll?organization=${orgId}`, icon: WalletCards, state: "Available" },
  ];
  return <main className="app-shell"><aside className="sidebar"><a className="brand" href="/workspace"><span className="brand-name">LET’S GO.</span><span className="brand-sub">CENTRAL OS</span></a><div className="org-switch"><span className="org-mark">LG</span><span className="org-copy"><b>{orgName(membership)}</b><small>{membership.role}</small></span></div><div className="nav-caption">WORKSPACE</div><nav aria-label="Main navigation"><a className="nav-link" href={`/workspace?organization=${orgId}`}>Overview</a><a className="nav-link" href={`/workspace/tasks?organization=${orgId}`}>My tasks</a><a className="nav-link" href={`/workspace/team?organization=${orgId}`}>Team & KPIs</a><a className="nav-link active" href={`/workspace/people?organization=${orgId}`}>Attendance & Payroll</a></nav><div className="sidebar-bottom"><div className="profile"><div className="avatar avatar-dark">{(user.email ?? "LG").slice(0, 2).toUpperCase()}</div><div><b>{user.email}</b><small>{membership.role}</small></div><form action="/auth/signout" method="post"><button className="signout-inline" aria-label="Sign out">↗</button></form></div></div></aside><section className="main-area"><header className="topbar"><div className="breadcrumbs"><span>{orgName(membership)}</span><span className="slash">/</span><b>Attendance & Payroll</b><span className="live-label">Employee self-service & HR</span></div><span className="signed-in-as">{user.email}</span></header><div id="main-content" tabIndex={-1} className="content-wrap"><section className="welcome-row"><div><div className="eyebrow">PEOPLE OPERATIONS</div><h1>Attendance & Payroll</h1><p>One home for attendance, time off, employee records and payroll workflows.</p></div><Gauge size={20}/></section><PeopleSubnav organizationId={orgId} active="overview"/><section className="metrics-grid" aria-label="People permissions"><article className="metric card"><div className="metric-top"><span>Attendance access</span></div><div className="metric-value">{canManageAttendance ? "HR view" : "My records"}</div><div className="live-metric-detail">{canManageAttendance ? "Team attendance is enabled for your role" : "Only your own attendance is shown"}</div></article><article className="metric card"><div className="metric-top"><span>Leave access</span></div><div className="metric-value">{canManageLeave ? "Review queue" : "My requests"}</div><div className="live-metric-detail">{canManageLeave ? "You can review employee requests" : "Submit requests and see decisions"}</div></article></section><section className="integration-grid">{cards.map(({ title, detail, href, icon: Icon, state }) => <a className="card integration-card" href={href} key={title}><span className="metric-icon"><Icon size={18}/></span><span><b>{title}</b><small>{detail}</small></span><span className={`stage-pill ${state === "Available" ? "stage-completed" : "stage-review"}`}>{state}</span></a>)}</section><section className="card leads-card"><div className="leads-heading"><div><h2>Employee work & KPI tracking</h2><p>Open team scorecards for task completion, on-time delivery, and won leads. Compensation decisions remain human-reviewed.</p></div><a href={`/workspace/team?organization=${orgId}`}>Open team KPIs →</a></div></section><footer className="footer"><span>© 2026 Let’s Go Central</span><span>HR and payroll data access is permission-gated</span></footer></div></section></main>;
}
