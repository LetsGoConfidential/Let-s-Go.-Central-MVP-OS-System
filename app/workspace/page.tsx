import { redirect } from "next/navigation";
import Link from "next/link";
import { Activity, BarChart3, Bot, CalendarClock, CircleAlert, FileText, ListTodo, Users, WalletCards } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { createWorkspace } from "./actions";
import { taskDateLabel } from "@/lib/tasks/dates.mjs";

type Membership = { organization_id: string; role: string; department: string | null; title: string | null; organizations: { name: string; slug: string; timezone: string } | { name: string; slug: string; timezone: string }[] | null };

function organizationName(membership: Membership) {
  const relation = membership.organizations;
  return Array.isArray(relation) ? relation[0]?.name ?? "Agency workspace" : relation?.name ?? "Agency workspace";
}

function Metric({ label, value, detail, icon: Icon }: { label: string; value: number; detail: string; icon: typeof Users }) {
  return <article className="metric card"><div className="metric-top"><span>{label}</span><span className="metric-icon"><Icon size={17} /></span></div><div className="metric-value">{value}</div><div className="live-metric-detail">{detail}</div></article>;
}

export default async function WorkspacePage({ searchParams }: { searchParams: Promise<{ organization?: string; onboarding?: string; welcome?: string }> }) {
  const { organization: requestedOrg, onboarding, welcome } = await searchParams;
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { data: membershipRows } = await supabase
    .from("org_members")
    .select("organization_id, role, department, title, organizations(name, slug, timezone)")
    .eq("user_id", user.id)
    .eq("status", "active");
  const memberships = (membershipRows ?? []) as unknown as Membership[];
  const activeMembership = memberships.find((membership) => membership.organization_id === requestedOrg)
    ?? memberships.find((membership) => (Array.isArray(membership.organizations) ? membership.organizations[0] : membership.organizations)?.slug === "lets-go-digitals")
    ?? memberships[0];

  if (!activeMembership) {
    const onboardingError = onboarding === "slug-taken" ? "That workspace address is already in use. Choose another one." : onboarding === "invalid" ? "Enter a workspace name and a valid address (lowercase letters, numbers, and hyphens)." : onboarding ? "We couldn’t create the workspace. Please retry." : null;
    return <main className="workspace-gate"><div className="workspace-panel onboarding-panel"><span className="brand-name">LET’S GO.</span><span className="brand-sub">CENTRAL OS</span><div className="eyebrow onboarding-eyebrow">YOUR AGENCY WORKSPACE</div><h1>Create your workspace</h1><p>You’re signed in as <b>{user.email}</b>. Set up an organization to start managing your clients, delivery, team, and finances.</p>{onboardingError && <div className="auth-error onboarding-error" role="alert">{onboardingError}</div>}<form action={createWorkspace} className="onboarding-form"><label htmlFor="organization_name">Workspace name<input id="organization_name" name="organization_name" required minLength={2} maxLength={100} placeholder="Let’s Go Digitals"/></label><label htmlFor="organization_slug">Workspace address <small>Lowercase letters, numbers, and hyphens. Leave blank to create one from the name.</small><input id="organization_slug" name="organization_slug" minLength={3} maxLength={60} pattern="[a-z0-9]+(-[a-z0-9]+)*" placeholder="lets-go-digitals"/></label><button className="primary-button" type="submit">Create workspace</button></form><p className="onboarding-footnote">You’ll become the owner. You can invite your team from workspace settings.</p><form action="/auth/signout" method="post"><button className="signout-button">Sign out</button></form></div></main>;
  }

  const orgId = activeMembership.organization_id;
  const [{ data: canManageFinance }, { data: canWrite }, { data: canManageOwnSales }, { data: canUpdateOwnTasks }, { data: canManageTeam }, { data: canManageAttendance }, { data: canManageLeave }, { data: canManagePayroll }, { data: canManageOrganization }] = await Promise.all([
    supabase.rpc("has_org_permission", { target_org: orgId, permission_key: "finance.manage" }),
    supabase.rpc("has_org_permission", { target_org: orgId, permission_key: "workspace.write" }),
    supabase.rpc("has_org_permission", { target_org: orgId, permission_key: "sales.manage_own" }),
    supabase.rpc("has_org_permission", { target_org: orgId, permission_key: "tasks.self.update" }),
    supabase.rpc("has_org_permission", { target_org: orgId, permission_key: "team.performance.manage" }),
    supabase.rpc("has_org_permission", { target_org: orgId, permission_key: "hr.attendance.manage" }),
    supabase.rpc("has_org_permission", { target_org: orgId, permission_key: "hr.leave.manage" }),
    supabase.rpc("has_org_permission", { target_org: orgId, permission_key: "hr.payroll.manage" }),
    supabase.rpc("has_org_permission", { target_org: orgId, permission_key: "organization.manage" }),
  ]);
  const selfOnly = !canWrite && canUpdateOwnTasks;
  const canSeeWorkspaceOverview = Boolean(canWrite);
  const canManagePeople = Boolean(canManageAttendance || canManageLeave || canManagePayroll);
  const canReadAudit = Boolean(canManageOrganization || canManagePeople);
  const departmentLabel = activeMembership.department?.trim();
  const titleLabel = activeMembership.title?.trim();
  const salesTeamLabels = [departmentLabel, titleLabel].filter(Boolean).join(" ").toLowerCase();
  const isSalesDepartment = salesTeamLabels.includes("sales");
  const creativeTeamLabels = [departmentLabel, titleLabel].filter(Boolean).join(" ").toLowerCase();
  const isCreativeDepartment = ["production", "editor", "editing", "graphic", "design", "concept", "creative", "strategy"].some((term) => creativeTeamLabels.includes(term));
  const dashboardLabel = activeMembership.role === "owner" ? "Founder command center" : activeMembership.role === "admin" ? "Administrator workspace" : canWrite ? `${departmentLabel || "Manager"} workspace` : departmentLabel ? `${departmentLabel} home` : "My workspace";
  const requestNow = new Date();
  const requestNowIso = requestNow.toISOString();
  const projectRiskDate = new Date(requestNow.getTime() + 2 * 86400000).toISOString().slice(0, 10);
  const workspaceData = canSeeWorkspaceOverview ? await Promise.all([
    supabase.from("clients").select("id", { count: "exact", head: true }).eq("organization_id", orgId).eq("status", "active"),
    supabase.from("leads").select("id", { count: "exact", head: true }).eq("organization_id", orgId).not("stage", "in", "(won,lost)"),
    supabase.from("projects").select("id", { count: "exact", head: true }).eq("organization_id", orgId).in("status", ["planned", "in_progress", "internal_review", "client_review"]),
    supabase.from("tasks").select("id", { count: "exact", head: true }).eq("organization_id", orgId).neq("status", "done"),
    supabase.from("tasks").select("id", { count: "exact", head: true }).eq("organization_id", orgId).neq("status", "done").lt("due_at", requestNowIso),
    supabase.from("content_items").select("id", { count: "exact", head: true }).eq("organization_id", orgId).eq("status", "review"),
    supabase.from("projects").select("id", { count: "exact", head: true }).eq("organization_id", orgId).in("status", ["in_progress", "internal_review", "client_review"]).lte("due_date", projectRiskDate),
  ]) : null;
  const [clients, openLeads, projects, openTasks, overdueTasks, reviewContent, riskProjects] = workspaceData ?? [];
  const audit = canManageOrganization
    ? await supabase.from("audit_logs").select("id, action, entity_type, entity_id, created_at").eq("organization_id", orgId).order("created_at", { ascending: false }).limit(5)
    : { data: null };
  const personalData = selfOnly ? await Promise.all([
    supabase.from("tasks").select("id", { count: "exact", head: true }).eq("organization_id", orgId).eq("assignee_id", user.id).neq("status", "done"),
    supabase.from("tasks").select("id", { count: "exact", head: true }).eq("organization_id", orgId).eq("assignee_id", user.id).neq("status", "done").lt("due_at", requestNowIso),
    supabase.from("tasks").select("id,title,status,priority,due_at").eq("organization_id", orgId).eq("assignee_id", user.id).neq("status", "done").order("due_at", { ascending: true, nullsFirst: false }).limit(5),
  ]) : null;
  const [myOpenTasks, myOverdueTasks, myTasks] = personalData ?? [];
  const salesData = isSalesDepartment ? await Promise.all([
    supabase.from("leads").select("id", { count: "exact", head: true }).eq("organization_id", orgId).eq("owner_id", user.id).not("stage", "in", "(won,lost)"),
    supabase.from("leads").select("id", { count: "exact", head: true }).eq("organization_id", orgId).eq("owner_id", user.id).not("stage", "in", "(won,lost)").not("next_action_at", "is", null).lte("next_action_at", requestNowIso),
    supabase.from("leads").select("id,company_name,stage,estimated_value,next_action,next_action_at").eq("organization_id", orgId).eq("owner_id", user.id).not("stage", "in", "(won,lost)").order("next_action_at", { ascending: true, nullsFirst: false }).limit(5),
  ]) : null;
  const [myOpenLeads, myDueFollowups, mySalesLeads] = salesData ?? [];
  const productionData = isCreativeDepartment ? await Promise.all([
    supabase.from("content_items").select("id", { count: "exact", head: true }).eq("organization_id", orgId).eq("owner_id", user.id).neq("status", "published"),
    supabase.from("content_items").select("id", { count: "exact", head: true }).eq("organization_id", orgId).eq("owner_id", user.id).eq("status", "review"),
    supabase.from("content_items").select("id,title,format,channel,status,scheduled_at").eq("organization_id", orgId).eq("owner_id", user.id).neq("status", "published").order("scheduled_at", { ascending: true, nullsFirst: false }).limit(5),
  ]) : null;
  const [myOpenContent, myContentInReview, myProductionItems] = productionData ?? [];
  const [finance, financeTrend, receivablesAging] = canManageFinance ? await Promise.all([
    supabase.rpc("finance_summary", { target_org: orgId }),
    supabase.rpc("finance_monthly_trend", { target_org: orgId, month_count: 6 }),
    supabase.rpc("receivables_aging", { target_org: orgId }),
  ]) : [{ data: null }, { data: null }, { data: null }];

  const organizationRelation = activeMembership.organizations;
  const organizationTimezone = (Array.isArray(organizationRelation) ? organizationRelation[0]?.timezone : organizationRelation?.timezone) ?? "UTC";
  const organizationToday = new Intl.DateTimeFormat("en-CA", {
    timeZone: organizationTimezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(requestNow);
  const peopleDashboard = canSeeWorkspaceOverview && canManagePeople ? await Promise.all([
    canManageAttendance
      ? supabase.from("attendance_days").select("id", { count: "exact", head: true }).eq("organization_id", orgId).eq("work_date", organizationToday).not("checked_in_at", "is", null).is("checked_out_at", null)
      : Promise.resolve({ count: null }),
    canManageLeave
      ? supabase.from("leave_requests").select("id", { count: "exact", head: true }).eq("organization_id", orgId).eq("status", "pending")
      : Promise.resolve({ count: null }),
    canManagePayroll
      ? supabase.from("payroll_runs").select("period_start,status").eq("organization_id", orgId).order("period_start", { ascending: false }).limit(1).maybeSingle()
      : Promise.resolve({ data: null }),
  ]) : null;
  const [clockedInToday, pendingLeaveRequests, latestPayrollRun] = peopleDashboard ?? [{ count: null }, { count: null }, { data: null }];

  const orgName = organizationName(activeMembership);
  const metrics = canSeeWorkspaceOverview ? [
    { label: "Active clients", value: clients?.count ?? 0, detail: "Current customer accounts", icon: Users },
    { label: "Open sales leads", value: openLeads?.count ?? 0, detail: "Not yet won or closed", icon: Activity },
    { label: "Active projects", value: projects?.count ?? 0, detail: "Across your client work", icon: FileText },
    { label: "Open tasks", value: openTasks?.count ?? 0, detail: "Work still in progress", icon: ListTodo },
  ] : selfOnly ? [
    { label: "My open tasks", value: myOpenTasks?.count ?? 0, detail: "Assigned work in progress", icon: ListTodo },
    { label: "My overdue tasks", value: myOverdueTasks?.count ?? 0, detail: "Assigned work past its deadline", icon: CircleAlert },
  ] : [];

  return <main className="app-shell">
    <aside className="sidebar">
      <Link className="brand" href="/workspace"><span className="brand-name">LET’S GO.</span><span className="brand-sub">CENTRAL OS</span></Link>
      {memberships.length > 1 ? <form action="/workspace" className="org-switch"><span className="org-mark">LG</span><span className="org-copy"><b>{orgName}</b><small>{activeMembership.role}</small></span><select className="org-picker" aria-label="Switch workspace" name="organization" defaultValue={orgId}>{memberships.map((membership) => <option value={membership.organization_id} key={membership.organization_id}>{organizationName(membership)}</option>)}</select><button className="org-switch-button" aria-label="Open selected workspace">↗</button></form> : <div className="org-switch"><span className="org-mark">LG</span><span className="org-copy"><b>{orgName}</b><small>{activeMembership.role}</small></span></div>}
      <div className="nav-caption">WORKSPACE</div>
      <nav aria-label="Main navigation">
        <a className="nav-link active" href={`/workspace?organization=${orgId}`}><Activity size={17}/><span>Overview</span></a>
        {(canWrite || canManageOwnSales || isSalesDepartment) && <a className="nav-link" href={`/workspace/sales?organization=${orgId}`}><Activity size={17}/><span>{canWrite ? "Sales & CRM" : "My sales pipeline"}</span></a>}
        {canWrite && <><a className="nav-link" href={`/workspace/clients?organization=${orgId}`}><Users size={17}/><span>Clients</span></a><a className="nav-link" href={`/workspace/projects?organization=${orgId}`}><FileText size={17}/><span>Projects</span></a></>}
        {(canWrite || isCreativeDepartment) && <a className="nav-link" href={`/workspace/content?organization=${orgId}`}><CalendarClock size={17}/><span>{canWrite ? "Content" : "My content queue"}</span></a>}
        {(canWrite || selfOnly) && <a className="nav-link" href={`/workspace/tasks?organization=${orgId}`}><ListTodo size={17}/><span>{selfOnly ? "My tasks" : "Tasks"}</span></a>}
        <a className="nav-link" href={`/workspace/people?organization=${orgId}`}><Users size={17}/><span>Attendance &amp; Payroll</span></a>
        {(canWrite || canManageTeam || selfOnly) && <a className="nav-link" href={`/workspace/team?organization=${orgId}`}><Users size={17}/><span>{canManageTeam || canWrite ? "Team & KPIs" : "My KPIs"}</span></a>}
        {canManageFinance && <a className="nav-link" href={`/workspace/finance?organization=${orgId}`}><WalletCards size={17}/><span>Finance</span></a>}
        {canReadAudit && <a className="nav-link" href={`/workspace/audit?organization=${orgId}`}><Activity size={17}/><span>Audit history</span></a>}
        {canWrite && <><a className="nav-link" href={`/workspace/documents?organization=${orgId}`}><BarChart3 size={17}/><span>Documents &amp; Reports</span></a><a className="nav-link" href={`/workspace/integrations?organization=${orgId}`}><Users size={17}/><span>Integrations</span></a><a className="nav-link" href={`/workspace/automations?organization=${orgId}`}><Activity size={17}/><span>Automations</span></a><a className="nav-link" href={`/workspace/ai?organization=${orgId}`}><Bot size={17}/><span>AI Command Center</span></a></>}
      </nav>
      <div className="sidebar-bottom"><div className="profile"><div className="avatar avatar-dark">{(user.email ?? "LG").slice(0, 2).toUpperCase()}</div><div><b>{user.email}</b><small>{activeMembership.role}</small></div><form action="/auth/signout" method="post"><button className="signout-inline">↗</button></form></div></div>
    </aside>
    <section className="main-area">
      <header className="topbar"><div className="breadcrumbs"><span>{orgName}</span><span className="slash">/</span><b>Overview</b><span className="live-label">Live workspace</span></div><div className="top-actions"><span className="signed-in-as">{user.email}</span></div></header>
      <div id="main-content" tabIndex={-1} className="content-wrap">
        <section className="welcome-row"><div><div className="eyebrow">{dashboardLabel.toUpperCase()}</div><h1>{orgName}</h1><p>{welcome ? "Your workspace is ready. Start with your assigned tasks and the tools available to your role." : canSeeWorkspaceOverview ? departmentLabel ? `Your ${departmentLabel} home for assigned work, updates, and team metrics.` : "Here’s a live view of the work in your workspace." : selfOnly ? "Your daily workspace for assigned work, attendance, leave, and personal KPI updates." : canManagePeople ? "Your HR workspace for team attendance, time off, employee records, and payroll." : "Your workspace shows the tools and records available to your role."}</p></div></section>
        {metrics.length > 0 && <section className="metrics-grid" aria-label={canSeeWorkspaceOverview ? "Live workspace overview" : "My work summary"}>{metrics.map((metric) => <Metric key={metric.label} {...metric}/>)}</section>}
        {peopleDashboard && <section className="card finance-list-card"><div className="leads-heading"><div><h2>People snapshot</h2><p>Organization-timezone attendance, leave, and payroll status at a glance.</p></div><a href={`/workspace/people?organization=${orgId}`}>Open Attendance &amp; Payroll →</a></div><div className="integration-grid">{canManageAttendance && <a className="card integration-card" href={`/workspace/attendance?organization=${orgId}`}><span className="metric-icon"><CalendarClock size={18}/></span><span><b>{clockedInToday.count ?? 0} currently checked in</b><small>Active check-ins for {organizationToday}</small></span><span>Attendance →</span></a>}{canManageLeave && <a className="card integration-card" href={`/workspace/leave?organization=${orgId}`}><span className="metric-icon"><FileText size={18}/></span><span><b>{pendingLeaveRequests.count ?? 0} leave requests to review</b><small>Pending requests across your organization</small></span><span>Leave →</span></a>}{canManagePayroll && <a className="card integration-card" href={`/workspace/people/payroll?organization=${orgId}`}><span className="metric-icon"><WalletCards size={18}/></span><span><b>{latestPayrollRun.data ? `${new Intl.DateTimeFormat("en-IN", { month: "long", year: "numeric", timeZone: organizationTimezone }).format(new Date(`${latestPayrollRun.data.period_start}T12:00:00Z`))} payroll · ${latestPayrollRun.data.status}` : "No payroll run yet"}</b><small>Private payroll amounts stay in the payroll section</small></span><span>Payroll →</span></a>}</div></section>}
        {selfOnly && <section className="card finance-list-card"><div className="leads-heading"><div><h2>My next tasks</h2><p>Only tasks assigned to your account appear here.</p></div><a href={`/workspace/tasks?organization=${orgId}`}>Open my tasks →</a></div>{myTasks?.data?.length ? <div className="activity-list">{myTasks.data.map((task) => <a className="attention-item" href={`/workspace/tasks/${task.id}?organization=${orgId}`} key={task.id}><div className="activity-copy"><b>{task.title}</b><small>{task.status.replaceAll("_", " ")} · {task.priority}{task.due_at ? ` · Due ${taskDateLabel(task.due_at, organizationTimezone, false)}` : " · No deadline"}</small></div><span aria-hidden="true">→</span></a>)}</div> : <div className="empty-state"><b>No open work assigned</b><span>Your manager can assign a task when work is ready.</span></div>}</section>}
        {isSalesDepartment && <section className="card finance-list-card"><div className="leads-heading"><div><h2>My sales pipeline</h2><p>Owned leads only · your open opportunities and next follow-ups</p></div><a href={`/workspace/sales?organization=${orgId}`}>Open Sales &amp; CRM →</a></div><div className="sales-detail-metrics"><article className="metric card"><div className="metric-top"><span>My open leads</span><Activity size={16}/></div><div className="metric-value">{myOpenLeads?.count ?? 0}</div><div className="live-metric-detail">Owned opportunities not won or lost</div></article><article className="metric card"><div className="metric-top"><span>Follow-ups due</span><CalendarClock size={16}/></div><div className="metric-value">{myDueFollowups?.count ?? 0}</div><div className="live-metric-detail">Due now or overdue</div></article></div>{mySalesLeads?.data?.length ? <div className="activity-list">{mySalesLeads.data.map((lead) => <a className="attention-item" href={`/workspace/sales/${lead.id}?organization=${orgId}`} key={lead.id}><div className="activity-copy"><b>{lead.company_name}</b><small>{lead.stage.replaceAll("_", " ")} · {lead.next_action || "No next action"}{lead.next_action_at ? ` · ${new Date(lead.next_action_at).toLocaleDateString("en-IN", { day: "numeric", month: "short" })}` : ""}</small></div><span className="live-metric-detail">{new Intl.NumberFormat("en-IN", { maximumFractionDigits: 0 }).format(Number(lead.estimated_value ?? 0))}</span></a>)}</div> : <div className="empty-state"><b>No open leads assigned to you</b><span>Leads assigned to your account will appear here.</span></div>}</section>}
        {isCreativeDepartment && <section className="card finance-list-card"><div className="leads-heading"><div><h2>{creativeTeamLabels.includes("concept") || creativeTeamLabels.includes("strateg") ? "My concept queue" : creativeTeamLabels.includes("design") || creativeTeamLabels.includes("graphic") ? "My design queue" : "My production queue"}</h2><p>Content items you own · keep drafts, reviews, and publish dates moving</p></div><a href={`/workspace/content?organization=${orgId}`}>Open content calendar →</a></div><div className="sales-detail-metrics"><article className="metric card"><div className="metric-top"><span>Open content items</span><FileText size={16}/></div><div className="metric-value">{myOpenContent?.count ?? 0}</div><div className="live-metric-detail">Owned items not yet published</div></article><article className="metric card"><div className="metric-top"><span>Waiting for review</span><CalendarClock size={16}/></div><div className="metric-value">{myContentInReview?.count ?? 0}</div><div className="live-metric-detail">Owned items in the review stage</div></article></div>{myProductionItems?.data?.length ? <div className="activity-list">{myProductionItems.data.map((item) => <a className="attention-item" href={`/workspace/content/${item.id}?organization=${orgId}`} key={item.id}><div className="activity-copy"><b>{item.title}</b><small>{item.format}{item.channel ? ` · ${item.channel}` : ""} · {item.status.replaceAll("_", " ")}{item.scheduled_at ? ` · ${new Date(item.scheduled_at).toLocaleDateString("en-IN", { day: "numeric", month: "short" })}` : ""}</small></div><span aria-hidden="true">→</span></a>)}</div> : <div className="empty-state"><b>Your department queue is clear</b><span>Content items you own will appear here until they are published.</span></div>}</section>}
        {canManagePeople && !canWrite && <section className="card finance-list-card"><div className="leads-heading"><div><h2>HR operations</h2><p>Open a people workflow with the permissions assigned to your account.</p></div></div><div className="integration-grid"><a className="card integration-card" href={`/workspace/attendance?organization=${orgId}`}><span className="metric-icon"><CalendarClock size={18}/></span><span><b>Attendance</b><small>{canManageAttendance ? "Review team check-ins and correction requests" : "View your own workday history"}</small></span><span>Open →</span></a><a className="card integration-card" href={`/workspace/leave?organization=${orgId}`}><span className="metric-icon"><FileText size={18}/></span><span><b>Leave & time off</b><small>{canManageLeave ? "Review employee leave requests and balances" : "Submit a request and check your balance"}</small></span><span>Open →</span></a>{canManagePayroll && <a className="card integration-card" href={`/workspace/people/payroll?organization=${orgId}`}><span className="metric-icon"><WalletCards size={18}/></span><span><b>Payroll & compensation</b><small>Manage restricted pay records and monthly runs</small></span><span>Open →</span></a>}</div></section>}
        {canManageFinance && <section className="finance-live-section"><div className="live-section-heading"><h2>Finance this month</h2><a href={`/workspace/finance?organization=${orgId}`}>Open finance →</a></div>{finance.data?.length ? <div className="finance-live-grid">{finance.data.map((row) => {const format = new Intl.NumberFormat("en-IN", { style: "currency", currency: row.currency.trim(), maximumFractionDigits: 0 }); return <article className="card finance-live-card" key={row.currency}><div className="finance-currency">{row.currency.trim()}</div><div className="finance-live-values"><div><span>Revenue</span><b>{format.format(Number(row.monthly_revenue))}</b></div><div><span>Receivables</span><b>{format.format(Number(row.receivables))}</b></div><div><span>Expenses</span><b>{format.format(Number(row.monthly_expenses))}</b></div><div><span>Est. profit</span><b>{format.format(Number(row.estimated_profit))}</b></div></div></article>;})}</div> : <div className="finance-empty">Finance totals will appear when invoices and expenses are recorded. No preview amounts are shown in this signed-in workspace.</div>}</section>}
        {canManageFinance && <section className="founder-finance-reports"><article className="card finance-list-card"><div className="leads-heading"><div><h2>Six-month cash flow</h2><p>Monthly payments received less recorded expenses</p></div><a href={`/workspace/finance?organization=${orgId}`}>View detail →</a></div>{financeTrend.data?.length ? <div className="founder-trend">{Array.from(new Set(financeTrend.data.map((row) => row.currency.trim()))).map((currency) => { const rows = financeTrend.data.filter((row) => row.currency.trim() === currency); const max = Math.max(1, ...rows.flatMap((row) => [Number(row.revenue), Number(row.expenses)])); return <div className="founder-trend-currency" key={currency}><span className="finance-currency">{currency}</span><div className="founder-trend-bars">{rows.map((row) => <div className="founder-month" key={row.month_start} title={`${new Date(`${row.month_start}T12:00:00`).toLocaleDateString("en-IN", { month: "long", year: "numeric" })}: received ${Number(row.revenue)}, expenses ${Number(row.expenses)}`}><div className="founder-bar-pair"><i className="revenue-bar" style={{ height: `${Math.max(Number(row.revenue) > 0 ? 3 : 0, Number(row.revenue) / max * 100)}%` }}/><i className="expense-bar" style={{ height: `${Math.max(Number(row.expenses) > 0 ? 3 : 0, Number(row.expenses) / max * 100)}%` }}/></div><small>{new Date(`${row.month_start}T12:00:00`).toLocaleDateString("en-IN", { month: "short" })}</small></div>)}</div></div>; })}<div className="trend-legend"><span><i className="revenue-key"/> Received</span><span><i className="expense-key"/> Expenses</span></div></div> : <p className="finance-empty">Apply the finance reporting migration to show cash-flow trends.</p>}</article><article className="card finance-list-card"><div className="leads-heading"><div><h2>Receivables aging</h2><p>Outstanding balances grouped by currency</p></div><a href={`/workspace/finance?organization=${orgId}`}>View detail →</a></div>{receivablesAging.data?.length ? <div className="aging-groups">{Array.from(new Set(receivablesAging.data.map((row) => row.currency.trim()))).map((currency) => { const format = new Intl.NumberFormat("en-IN", { style: "currency", currency, maximumFractionDigits: 0 }); const total = receivablesAging.data.filter((row) => row.currency.trim() === currency).reduce((sum, row) => sum + Number(row.amount), 0); return <div className="aging-row founder-aging-row" key={currency}><span><b>{currency}</b><small>{receivablesAging.data.filter((row) => row.currency.trim() === currency).reduce((sum, row) => sum + Number(row.invoice_count), 0)} open invoices</small></span><strong>{format.format(total)}</strong></div>; })}</div> : <p className="finance-empty">No outstanding issued invoices.</p>}</article></section>}
        {canSeeWorkspaceOverview && <section className="attention card"><div className="section-heading"><div className="heading-icon warning"><CircleAlert size={18}/></div><div><h2>Needs your attention</h2><p>Items that may need a follow-up.</p></div></div><div className="attention-list live-attention">
          <div className="attention-item"><span className="status-dot amber"/><div><b>{overdueTasks?.count ?? 0} overdue tasks</b><small>Open tasks past their due date</small></div></div>
          <div className="attention-item"><span className="status-dot blue"/><div><b>{reviewContent?.count ?? 0} content items in review</b><small>Waiting for an approval decision</small></div></div>
          <div className="attention-item"><span className="status-dot rose"/><div><b>{riskProjects?.count ?? 0} projects due within 48 hours</b><small>Active delivery work close to its due date</small></div></div>
        </div></section>}
        {canSeeWorkspaceOverview && <section className="lower-grid live-lower-grid">
          <article className="card activity-card live-card"><div className="card-heading"><div><h2>Recent activity</h2><p>Latest changes recorded in this workspace</p></div>{canManageOrganization && <a className="finance-action-button" href={`/workspace/audit?organization=${orgId}`}>View audit history</a>}</div>
            {canManageOrganization ? audit?.data?.length ? <div className="activity-list">{audit.data.map((event) => <div className="activity-item" key={event.id}><div className="avatar avatar-blue">LG</div><div className="activity-copy"><p><b>{event.action}</b> · {event.entity_type.replaceAll("_", " ")}{event.entity_id ? ` #${event.entity_id.slice(0, 8)}` : ""}</p><small>{new Date(event.created_at).toLocaleString()}</small></div></div>)}</div> : <p className="empty-state">No recent activity yet. Changes to clients, leads, projects, tasks, content, and invoices will appear here.</p> : <p className="data-note">Workspace audit history is available to owners and administrators.</p>}
          </article>
          <article className="card activity-card live-card"><div className="card-heading"><div><h2>Workspace status</h2><p>Live records, protected by organization membership</p></div></div><div className="workspace-status"><div><span>Organization</span><b>{orgName}</b></div><div><span>Your role</span><b>{activeMembership.role}</b></div><div><span>Data source</span><b>Supabase · PostgreSQL</b></div></div><p className="data-note">Financial totals and reports will appear once invoice payment records and expense entries are connected to the dashboard.</p></article>
        </section>}
        <footer className="footer"><span>© 2026 Let’s Go Central</span><span>Live organization-scoped workspace</span></footer>
      </div>
    </section>
  </main>;
}
