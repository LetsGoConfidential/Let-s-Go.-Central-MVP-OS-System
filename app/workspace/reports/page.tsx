import { WorkspaceNav } from "@/app/workspace/WorkspaceNav";
import { redirect } from "next/navigation";
import { Activity, CircleAlert, Timer, Users } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { resolveOrganizationMembership } from "@/lib/organizations/membership.mjs";

type Membership = { organization_id: string; role: string; organizations: { name: string } | { name: string }[] | null };
const orgName = (row: Membership) => (Array.isArray(row.organizations) ? row.organizations[0] : row.organizations)?.name ?? "Agency workspace";
const percent = (part: number, total: number) => total ? Math.round(part / total * 100) : 0;

export default async function ReportsPage({ searchParams }: { searchParams: Promise<{ organization?: string; days?: string; department?: string }> }) {
  const params = await searchParams;
  const days = [30, 90, 365].includes(Number(params.days)) ? Number(params.days) : 90;
  const reportEndDate = new Date().toISOString().slice(0, 10);
  const reportStartDateValue = new Date(`${reportEndDate}T12:00:00Z`);
  reportStartDateValue.setUTCDate(reportStartDateValue.getUTCDate() - days);
  const reportStartDate = reportStartDateValue.toISOString().slice(0, 10);
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const { data: rows } = await supabase.from("org_members").select("organization_id,role,organizations(name)").eq("user_id", user.id).eq("status", "active");
  const memberships = (rows ?? []) as unknown as Membership[];
  const membership = resolveOrganizationMembership(memberships, params.organization);
  if (!membership) redirect("/workspace");
  const organizationId = membership.organization_id;
  const { data: canViewReports, error: reportAccessError } = await supabase.rpc("has_org_permission", {
    target_org: organizationId,
    permission_key: "workspace.write",
  });
  if (reportAccessError || !canViewReports) redirect(`/workspace?organization=${organizationId}`);
  const [{ data: summaryRows, error: summaryError }, { data: workloadRows, error: workloadError }, { data: canViewPerformance }] = await Promise.all([
    supabase.rpc("report_summary", { target_org: organizationId, days_back: days }),
    supabase.rpc("report_team_workload", { target_org: organizationId }),
    supabase.rpc("has_org_permission", { target_org: organizationId, permission_key: "team.performance.manage" }),
  ]);
  const { data: goalRows } = canViewPerformance
    ? await supabase.from("employee_kpi_goals").select("id,member_id,title,target,actual_value,unit,department_snapshot,period_start,period_end").eq("organization_id", organizationId).lte("period_start", reportEndDate).gte("period_end", reportStartDate).order("department_snapshot").order("period_start", { ascending: false })
    : { data: [] };
  const goalMemberIds = [...new Set((goalRows ?? []).map((goal) => goal.member_id))];
  const { data: goalProfiles } = goalMemberIds.length ? await supabase.from("profiles").select("id,full_name").in("id", goalMemberIds) : { data: [] };
  const goalNames = new Map((goalProfiles ?? []).map((profile) => [profile.id, profile.full_name || "Teammate"]));
  const departmentNames = [...new Set((goalRows ?? []).map((goal) => goal.department_snapshot.trim() || "Unassigned"))].sort((a, b) => a.localeCompare(b));
  const selectedDepartment = departmentNames.includes(params.department ?? "") ? params.department! : "all";
  const visibleGoals = (goalRows ?? []).filter((goal) => selectedDepartment === "all" || (goal.department_snapshot.trim() || "Unassigned") === selectedDepartment);
  const summary = summaryRows?.[0];
  const closedLeads = Number(summary?.won_leads ?? 0) + Number(summary?.lost_leads ?? 0);
  const closedWinRate = percent(Number(summary?.won_leads ?? 0), closedLeads);
  const onTimeRate = summary && summary.completed_tasks_with_due_date ? percent(summary.on_time_tasks_in_period, summary.completed_tasks_with_due_date) : null;
  const clients = [
    { key: "healthy", label: "Healthy", count: Number(summary?.healthy_clients ?? 0), color: "client-health-healthy" },
    { key: "needs_attention", label: "Needs attention", count: Number(summary?.needs_attention_clients ?? 0), color: "client-health-attention" },
    { key: "at_risk", label: "At risk", count: Number(summary?.at_risk_clients ?? 0), color: "client-health-risk" },
    { key: "churned", label: "Churned", count: Number(summary?.churned_clients ?? 0), color: "client-health-churned" },
  ];
  const maxLoad = Math.max(1, ...(workloadRows ?? []).map((row) => Number(row.open_tasks)));
  const periodLabel = summary?.period_start ? new Date(`${summary.period_start}T12:00:00`).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }) : "—";
  return <main className="app-shell"><aside className="sidebar"><a className="brand" href={`/workspace?organization=${organizationId}`}><span className="brand-name">LET’S GO.</span><span className="brand-sub">CENTRAL OS</span></a><div className="org-switch"><span className="org-mark">LG</span><span className="org-copy"><b>{orgName(membership)}</b><small>{membership.role}</small></span></div><div className="nav-caption">WORKSPACE</div><WorkspaceNav organizationId={organizationId} active="reports"/><div className="sidebar-bottom"><div className="profile"><div className="avatar avatar-dark">{(user.email ?? "LG").slice(0, 2).toUpperCase()}</div><div><b>{user.email}</b><small>{membership.role}</small></div><form action="/auth/signout" method="post"><button className="signout-inline" aria-label="Sign out">↗</button></form></div></div></aside>
  <section className="main-area"><header className="topbar"><div className="breadcrumbs"><span>{orgName(membership)}</span><span className="slash">/</span><b>Reports</b><span className="live-label">Live workspace</span></div><span className="signed-in-as">{user.email}</span></header><div id="main-content" tabIndex={-1} className="content-wrap reports-wrap"><section className="welcome-row"><div><div className="eyebrow">AGENCY PERFORMANCE</div><h1>Reports</h1><p>Understand current pipeline, delivery reliability, client health, and team workload.</p></div><nav className="report-period-tabs" aria-label="Reporting period">{[30, 90, 365].map((value) => <a key={value} className={days === value ? "selected" : ""} href={`/workspace/reports?organization=${organizationId}&days=${value}`}>{value === 365 ? "12 months" : `${value} days`}</a>)}</nav></section>
  {(summaryError || workloadError || !summary) && <div className="auth-error" role="alert">Reports are unavailable. Apply the reporting migration and confirm workspace database access.</div>}
  <div className="report-metric-grid"><article className="card report-metric-card"><div className="metric-top"><span>Open pipeline</span><Activity size={15}/></div><b className="report-primary-number">{Number(summary?.open_leads ?? 0)}</b><small>Won {Number(summary?.won_leads ?? 0)} · Lost {Number(summary?.lost_leads ?? 0)}</small><div className="report-progress-track"><i className="report-fill-blue" style={{ width: `${closedWinRate}%` }}/></div><p>{closedLeads ? `${closedWinRate}% win rate among currently closed leads` : "No closed lead outcomes yet"}</p></article>
  <article className="card report-metric-card"><div className="metric-top"><span>On-time delivery</span><Timer size={15}/></div><b className="report-primary-number">{onTimeRate === null ? "—" : `${onTimeRate}%`}</b><small>{Number(summary?.on_time_tasks_in_period ?? 0)} on time of {Number(summary?.completed_tasks_with_due_date ?? 0)} completed tasks with a due date</small><div className="report-progress-track"><i className="report-fill-green" style={{ width: `${onTimeRate ?? 0}%` }}/></div><p>Tasks completed since {periodLabel} with a recorded due date</p></article>
  <article className="card report-metric-card"><div className="metric-top"><span>Client health</span><Users size={15}/></div><b className="report-primary-number">{Number(summary?.active_clients ?? 0)}</b><small>Active client accounts · current status snapshot</small><div className="client-health-legend">{clients.map((client) => <span key={client.key}><i className={client.color}/>{client.label} <b>{client.count}</b></span>)}</div><p>Health categories describe current account status, not retention over time.</p></article></div>
  <div className="report-detail-grid"><section className="card report-card"><div className="leads-heading"><div><h2>Team workload</h2><p>Open tasks currently assigned to active teammates</p></div><Users size={16}/></div>{workloadRows?.length ? <div className="team-workload-list">{workloadRows.map((member) => <div className="team-workload-row" key={member.member_id}><div className="team-workload-heading"><b>{member.full_name || "Teammate"}</b><span>{member.open_tasks} open · {member.blocked_tasks} blocked · {member.overdue_tasks} overdue</span></div><div className="report-progress-track"><i className="report-fill-blue" style={{ width: `${Math.round(Number(member.open_tasks) / maxLoad * 100)}%` }}/></div></div>)}</div> : <p className="finance-empty">No active teammates in this workspace.</p>}<div className="report-definition-note"><CircleAlert size={14}/><span>Task counts show assigned work, not hours or utilization. Add time tracking and capacity targets before treating this as a utilization report.</span></div></section>
  <section className="card report-card"><div className="leads-heading"><div><h2>Delivery snapshot</h2><p>Current tasks and completed work in the selected period</p></div><Timer size={16}/></div><div className="report-stat-list"><div><span>Open tasks</span><b>{Number(summary?.open_tasks ?? 0)}</b></div><div><span>Blocked tasks</span><b>{Number(summary?.blocked_tasks ?? 0)}</b></div><div><span>Completed in period</span><b>{Number(summary?.completed_tasks_in_period ?? 0)}</b></div><div><span>Completed with no due date</span><b>{Math.max(0, Number(summary?.completed_tasks_in_period ?? 0) - Number(summary?.completed_tasks_with_due_date ?? 0))}</b></div></div><p className="report-definition-note plain">On-time rate excludes completed tasks that have no due date. Period: trailing {days} days.</p></section></div>
  {canViewPerformance && <section className="card report-card department-kpi-report"><div className="leads-heading"><div><h2>Department KPI report</h2><p>Manager-only scorecard snapshot · periods overlapping the trailing {days} days · actuals compared with assigned targets</p></div><a className="finance-action-button" href={`/workspace/reports/export?organization=${organizationId}&days=${days}${selectedDepartment !== "all" ? `&department=${encodeURIComponent(selectedDepartment)}` : ""}`}>Download CSV</a></div><form className="report-department-filter" action="/workspace/reports"><input type="hidden" name="organization" value={organizationId}/><input type="hidden" name="days" value={days}/><label>Department<select name="department" defaultValue={selectedDepartment}><option value="all">All departments</option>{departmentNames.map((name) => <option key={name} value={name}>{name}</option>)}</select></label><button className="finance-action-button" type="submit">Apply</button></form>{visibleGoals.length ? <div className="table-scroll"><table className="lead-table"><thead><tr><th>Employee</th><th>Department</th><th>KPI</th><th>Target</th><th>Actual</th><th>Progress</th><th>Period</th></tr></thead><tbody>{visibleGoals.map((goal) => { const progress = goal.target > 0 ? Math.min(100, Math.round(Number(goal.actual_value) / Number(goal.target) * 100)) : 0; return <tr key={goal.id}><td>{goalNames.get(goal.member_id) ?? "Teammate"}</td><td>{goal.department_snapshot || "Unassigned"}</td><td>{goal.title}</td><td>{Number(goal.target).toLocaleString("en-IN")} {goal.unit}</td><td>{Number(goal.actual_value).toLocaleString("en-IN")} {goal.unit}</td><td>{progress}%</td><td>{goal.period_start} – {goal.period_end}</td></tr>; })}</tbody></table></div> : <p className="finance-empty">No KPI goals overlap the selected period for this department. Create a scorecard under Team & KPIs first.</p>}<p className="report-definition-note plain">This report summarizes manager-entered goals and current recorded progress. It does not make automatic compensation or employment decisions.</p></section>}
  <footer className="footer"><span>© 2026 Let’s Go Central</span><span>Organization-scoped reporting · Snapshot as of today</span></footer></div></section></main>;
}
