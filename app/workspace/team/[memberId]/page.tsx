import { notFound, redirect } from "next/navigation";
import { ArrowLeft, CheckCircle2, Clock3, ShieldCheck, UserRound } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { saveEmployeeKpiGoal, saveTeamPerformanceReview } from "../actions";
import KpiProgressEditor from "../KpiProgressEditor";

type Membership = { organization_id: string; role: string; organizations: { name: string; timezone: string; currency: string } | { name: string; timezone: string; currency: string }[] | null };
function orgInfo(row: Membership) { return (Array.isArray(row.organizations) ? row.organizations[0] : row.organizations) ?? { name: "Agency workspace", timezone: "Asia/Kolkata", currency: "INR" }; }
const taskLabels: Record<string, string> = { todo: "To do", in_progress: "In progress", blocked: "Blocked", done: "Done" };
function currentMonth(timeZone: string) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit" }).formatToParts(new Date()).map(({ type, value }) => [type, value]));
  return `${parts.year}-${parts.month}`;
}
function validMonth(value?: string) { return value && /^\d{4}-(0[1-9]|1[0-2])$/.test(value) ? value : null; }
function monthLabel(value: string) { return new Intl.DateTimeFormat("en-IN", { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${value}-01T00:00:00Z`)); }
function nextDate(value: string) { const date = new Date(`${value}T00:00:00.000Z`); date.setUTCDate(date.getUTCDate() + 1); return date.toISOString().slice(0, 10); }
function zonedDateStart(value: string, timeZone: string) {
  const [year, month, day] = value.split("-").map(Number);
  const desiredUtc = Date.UTC(year, month - 1, day);
  let timestamp = desiredUtc;
  const formatter = new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" });
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const parts = Object.fromEntries(formatter.formatToParts(new Date(timestamp)).map(({ type, value: part }) => [type, part]));
    const representedUtc = Date.UTC(Number(parts.year), Number(parts.month) - 1, Number(parts.day), Number(parts.hour), Number(parts.minute), Number(parts.second));
    timestamp += desiredUtc - representedUtc;
  }
  return new Date(timestamp).toISOString();
}

export default async function TeamMemberPage({ params, searchParams }: { params: Promise<{ memberId: string }>; searchParams: Promise<{ organization?: string; month?: string; error?: string; saved?: string; kpi_saved?: string; kpi_updated?: string }> }) {
  const [{ memberId }, query] = await Promise.all([params, searchParams]);
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const { data: membershipRows } = await supabase.from("org_members").select("organization_id,role,organizations(name,timezone,currency)").eq("user_id", user.id).eq("status", "active");
  const memberships = (membershipRows ?? []) as unknown as Membership[];
  const membership = memberships.find((row) => row.organization_id === query.organization) ?? memberships[0];
  if (!membership) redirect("/workspace");
  const organizationId = membership.organization_id;
  const org = orgInfo(membership);
  const orgCurrency = /^[A-Z]{3}$/.test(org.currency) ? org.currency : "INR";
  const [{ data: member }, { data: canManage }, { count: openTaskCount }, { count: overdueTaskCount }, { count: completedTaskCount }] = await Promise.all([
    supabase.from("org_members").select("user_id,role,title,department,status,joined_at,created_at").eq("organization_id", organizationId).eq("user_id", memberId).in("status", ["active", "suspended"]).neq("role", "client").maybeSingle(),
    supabase.rpc("has_org_permission", { target_org: organizationId, permission_key: "team.performance.manage" }),
    supabase.from("tasks").select("id", { count: "exact", head: true }).eq("organization_id", organizationId).eq("assignee_id", memberId).neq("status", "done"),
    supabase.from("tasks").select("id", { count: "exact", head: true }).eq("organization_id", organizationId).eq("assignee_id", memberId).neq("status", "done").lt("due_at", new Date().toISOString()),
    supabase.from("tasks").select("id", { count: "exact", head: true }).eq("organization_id", organizationId).eq("assignee_id", memberId).eq("status", "done"),
  ]);
  if (!member) notFound();
  const [{ data: profile }, { data: tasks }, { data: projectRows }] = await Promise.all([
    supabase.from("profiles").select("id,full_name,avatar_url").eq("id", memberId).maybeSingle(),
    supabase.from("tasks").select("id,title,status,priority,due_at,completed_at,project_id,created_at").eq("organization_id", organizationId).eq("assignee_id", memberId).order("created_at", { ascending: false }).limit(30),
    supabase.from("projects").select("id,name").eq("organization_id", organizationId),
  ]);
  const reviewsQuery = canManage ? supabase.from("team_performance_reviews").select("id,author_id,updated_by,period_start,delivery_score,communication_score,ownership_score,client_care_score,highlights,growth_focus,manager_notes,created_at,updated_at").eq("organization_id", organizationId).eq("member_id", memberId).order("period_start", { ascending: false }).limit(12) : Promise.resolve({ data: [] });
  const [{ data: reviews }, { data: kpiGoals }] = await Promise.all([
    reviewsQuery,
    supabase.from("employee_kpi_goals").select("id,metric_key,title,target,actual_value,unit,department_snapshot,period_start,period_end,updated_at").eq("organization_id", organizationId).eq("member_id", memberId).order("period_start", { ascending: false }),
  ]);
  const goalIds = (kpiGoals ?? []).map((goal) => goal.id);
  const { data: kpiUpdates } = goalIds.length
    ? await supabase.from("employee_kpi_updates").select("id,goal_id,actual_value,evidence,actor_id,created_at").eq("organization_id", organizationId).in("goal_id", goalIds).order("created_at", { ascending: false }).limit(100)
    : { data: [] };
  const kpiActorIds = [...new Set((kpiUpdates ?? []).map((update) => update.actor_id))];
  const { data: kpiActorProfiles } = kpiActorIds.length
    ? await supabase.from("profiles").select("id,full_name").in("id", kpiActorIds)
    : { data: [] };
  const kpiActorNames = new Map((kpiActorProfiles ?? []).map((actor) => [actor.id, actor.full_name || "Workspace manager"]));
  const kpiUpdatesByGoal = new Map<string, NonNullable<typeof kpiUpdates>>();
  for (const update of kpiUpdates ?? []) kpiUpdatesByGoal.set(update.goal_id, [...(kpiUpdatesByGoal.get(update.goal_id) ?? []), update]);
  const kpiActuals = new Map<string, number>();
  await Promise.all((kpiGoals ?? []).map(async (goal) => {
    const start = zonedDateStart(goal.period_start, org.timezone);
    const end = zonedDateStart(nextDate(goal.period_end), org.timezone);
    if (goal.metric_key === "custom") {
      kpiActuals.set(goal.id, Number(goal.actual_value));
    } else if (goal.metric_key === "tasks_completed") {
      const { count } = await supabase.from("tasks").select("id", { count: "exact", head: true }).eq("organization_id", organizationId).eq("assignee_id", memberId).eq("status", "done").gte("completed_at", start).lt("completed_at", end);
      kpiActuals.set(goal.id, count ?? 0);
    } else if (goal.metric_key === "tasks_on_time") {
      const scheduled: { due_at: string | null; completed_at: string | null }[] = [];
      for (let offset = 0; ; offset += 500) {
        const { data } = await supabase.from("tasks").select("id,due_at,completed_at").eq("organization_id", organizationId).eq("assignee_id", memberId).eq("status", "done").not("due_at", "is", null).gte("completed_at", start).lt("completed_at", end).order("id").range(offset, offset + 499);
        const rows = data ?? [];
        scheduled.push(...rows);
        if (rows.length < 500) break;
      }
      kpiActuals.set(goal.id, scheduled.length ? Math.round(scheduled.filter((task) => task.due_at && task.completed_at && Date.parse(task.completed_at) <= Date.parse(task.due_at)).length * 100 / scheduled.length) : 0);
    } else {
      const { count } = await supabase.from("leads").select("id", { count: "exact", head: true }).eq("organization_id", organizationId).eq("owner_id", memberId).eq("stage", "won").gte("created_at", start).lt("created_at", end);
      kpiActuals.set(goal.id, count ?? 0);
    }
  }));
  const projects = new Map((projectRows ?? []).map((project) => [project.id, project.name]));
  const selectedMonth = validMonth(query.month) ?? currentMonth(org.timezone);
  const reviewForMonth = (reviews ?? []).find((review) => review.period_start === `${selectedMonth}-01`);
  const name = profile?.full_name || "Team member";
  const departmentKey = (member.department ?? "").toLowerCase();
  const departmentKpiSuggestions = departmentKey.includes("sales")
    ? ["Qualified follow-ups completed", "Qualified leads added", "Deals won"]
    : departmentKey.includes("human resource") || departmentKey === "hr"
      ? ["Employee requests resolved", "Attendance corrections processed", "Employee records reviewed"]
      : departmentKey.includes("production") || departmentKey.includes("editor")
        ? ["Videos edited and approved", "Revisions cleared", "Production deliverables on time"]
        : departmentKey.includes("graphic") || departmentKey.includes("design")
          ? ["Design assets approved", "Design revisions cleared", "On-time creative handoffs"]
          : departmentKey.includes("concept") || departmentKey.includes("creative")
            ? ["Concepts approved", "Client briefs completed", "Scripts delivered"]
            : departmentKey.includes("manager")
              ? ["Milestones completed", "Blockers resolved", "On-time team handoffs"]
              : ["Deliverables approved", "Work items completed", "On-time handoffs"];
  const target = `/workspace/team/${memberId}?organization=${organizationId}`;
  const errorMessage = query.error === "review-forbidden" ? "Your role cannot access private performance reviews." : query.error === "review-invalid" ? "Check the review month, member, and 1–5 ratings." : query.error === "review-save" ? "The review could not be saved. Please retry." : query.error === "kpi-forbidden" ? "Your role cannot manage employee KPI goals." : query.error === "kpi-invalid" ? "Check the goal, target, member, and date range." : query.error === "kpi-update-invalid" ? "Add a valid progress amount and at least 8 characters of evidence." : query.error === "kpi-update-save" ? "The progress update could not be saved. Please retry." : query.error === "kpi-save" ? "The KPI goal could not be saved. Please retry." : query.error ? "The team member details could not be saved." : null;
  const dateLabel = (value: string | null) => value ? new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", timeZone: org.timezone }).format(new Date(value)) : "No due date";

  return <main className="app-shell"><aside className="sidebar"><a className="brand" href="/workspace"><span className="brand-name">LET’S GO.</span><span className="brand-sub">CENTRAL OS</span></a><div className="org-switch"><span className="org-mark">LG</span><span className="org-copy"><b>{org.name}</b><small>{membership.role}</small></span></div><div className="nav-caption">WORKSPACE</div><nav aria-label="Main navigation"><a className="nav-link" href={`/workspace?organization=${organizationId}`}>Overview</a><a className="nav-link" href={`/workspace/sales?organization=${organizationId}`}>Sales &amp; CRM</a><a className="nav-link" href={`/workspace/clients?organization=${organizationId}`}>Clients</a><a className="nav-link" href={`/workspace/projects?organization=${organizationId}`}>Projects</a><a className="nav-link" href={`/workspace/content?organization=${organizationId}`}>Content</a><a className="nav-link" href={`/workspace/tasks?organization=${organizationId}`}>Tasks</a><a className="nav-link active" href={`/workspace/team?organization=${organizationId}`}>Team</a><a className="nav-link" href={`/workspace/finance?organization=${organizationId}`}>Finance</a></nav><div className="sidebar-bottom"><div className="profile"><div className="avatar avatar-dark">{(user.email ?? "LG").slice(0, 2).toUpperCase()}</div><div><b>{user.email}</b><small>{membership.role}</small></div><form action="/auth/signout" method="post"><button className="signout-inline" aria-label="Sign out">↗</button></form></div></div></aside>
  <section className="main-area"><header className="topbar"><div className="breadcrumbs"><span>{org.name}</span><span className="slash">/</span><a href={`/workspace/team?organization=${organizationId}`}>Team</a><span className="slash">/</span><b>{name}</b><span className="live-label">Live workspace</span></div><span className="signed-in-as">{user.email}</span></header><div id="main-content" tabIndex={-1} className="content-wrap team-detail-wrap"><a className="client-back" href={`/workspace/team?organization=${organizationId}`}><ArrowLeft size={14}/> All team members</a>
  <section className="team-member-hero card"><span className="team-member-avatar"><UserRound size={21}/></span><div><div className="eyebrow">TEAM MEMBER · {member.status.toUpperCase()}</div><h1>{name}</h1><p>{member.title || member.role}{member.department ? ` · ${member.department}` : " · Department unassigned"}{member.joined_at ? ` · Joined ${dateLabel(member.joined_at)}` : ""}</p></div><span className="stage-pill stage-completed">{member.role}</span></section>
  {query.saved && <div className="success-banner">Performance check-in saved for {monthLabel(selectedMonth)}.</div>}{query.kpi_saved && <div className="success-banner">Employee KPI goal saved.</div>}{query.kpi_updated && <div className="success-banner">KPI progress saved with its evidence note.</div>}{errorMessage && <div className="auth-error">{errorMessage}</div>}
  <section className="sales-summary-grid"><article className="metric card"><div className="metric-top"><span>Open assigned tasks</span><Clock3 size={16}/></div><div className="metric-value">{openTaskCount ?? 0}</div><div className="live-metric-detail">Work not marked complete</div></article><article className="metric card"><div className="metric-top"><span>Overdue</span><Clock3 size={16}/></div><div className="metric-value">{overdueTaskCount ?? 0}</div><div className="live-metric-detail">Open work past its due date</div></article><article className="metric card"><div className="metric-top"><span>Completed tasks</span><CheckCircle2 size={16}/></div><div className="metric-value">{completedTaskCount ?? 0}</div><div className="live-metric-detail">All completed assigned work</div></article></section>
  <section className="card leads-card kpi-scorecard">
    <div className="leads-heading"><div><h2>{member.department ? `${member.department} KPI scorecard` : "Employee KPI scorecard"}</h2><p>Department targets with measurable work outcomes · performance tracking never changes pay or access automatically</p></div><ShieldCheck size={16}/></div>
    {canManage && <>
      <form action={saveEmployeeKpiGoal} className="kpi-goal-form">
        <input type="hidden" name="organization_id" value={organizationId}/><input type="hidden" name="member_id" value={memberId}/>
        <label>Goal name<input name="title" list="department-kpi-suggestions" required minLength={2} maxLength={120} placeholder={member.department ? `Metric for ${member.department}` : "Name the department metric"}/><datalist id="department-kpi-suggestions">{departmentKpiSuggestions.map((suggestion) => <option key={suggestion} value={suggestion}/>)}</datalist></label>
        <label>Measured by<select name="metric_key" defaultValue={departmentKey.includes("sales") ? "leads_won" : "tasks_completed"}><option value="tasks_completed">Tasks completed (automatic)</option><option value="tasks_on_time">On-time delivery rate (automatic)</option>{departmentKey.includes("sales") && <option value="leads_won">Won leads owned (automatic)</option>}<option value="custom">Department metric (manager tracked)</option></select></label>
        <label>Unit<select name="unit" defaultValue="count"><option value="count">Count</option><option value="percent">Percent</option><option value="currency">Currency</option></select></label>
        <label>Target<input name="target" type="number" min="0.01" max="1000000000" step="0.01" required defaultValue="10"/></label>
        <small className="data-note">Manager-tracked goals start at zero. Record progress below with an evidence note.</small>
        <label>From<input name="period_start" type="date" required defaultValue={`${selectedMonth}-01`}/></label>
        <label>To<input name="period_end" type="date" required defaultValue={`${selectedMonth}-${new Date(Date.UTC(Number(selectedMonth.slice(0,4)), Number(selectedMonth.slice(5,7)), 0)).getUTCDate().toString().padStart(2,"0")}`}/></label>
        <button className="primary-button" type="submit">Save KPI goal</button>
      </form>
      <p className="performance-privacy-note">{!member.department ? "Assign a department in Team to see department-specific KPI guidance." : `Suggested ${member.department} measures: ${departmentKpiSuggestions.join(" · ")}. HR and compensation decisions require human review.`}</p>
    </>}
    {kpiGoals?.length ? <div className="kpi-goal-grid">{kpiGoals.map((goal) => {
      const actual = kpiActuals.get(goal.id) ?? 0;
      const reached = Math.min(100, Math.round(actual / goal.target * 100));
      const actualLabel = goal.unit === "currency" ? new Intl.NumberFormat("en-IN", { style: "currency", currency: orgCurrency, maximumFractionDigits: 2 }).format(actual) : `${actual}${goal.unit === "percent" ? "%" : ""}`;
      const targetLabel = goal.unit === "currency" ? new Intl.NumberFormat("en-IN", { style: "currency", currency: orgCurrency, maximumFractionDigits: 2 }).format(goal.target) : `${goal.target}${goal.unit === "percent" ? "%" : ""}`;
      return <article className="kpi-goal" key={goal.id}>
        <div className="kpi-goal-heading"><b>{goal.title}</b><span>{actualLabel} / {targetLabel}</span></div>
        <div className="kpi-progress"><span style={{ width: `${reached}%` }}/></div>
        <small>{goal.metric_key === "custom" ? `Manager-entered ${goal.unit} · ${goal.department_snapshot || "Department unassigned"}` : goal.metric_key === "tasks_completed" ? "Tasks completed within period" : goal.metric_key === "tasks_on_time" ? "Completed tasks with due dates finished on time" : "Won leads created within period"} · {goal.period_start} to {goal.period_end}</small>
        {goal.metric_key === "custom" && <KpiProgressEditor organizationId={organizationId} memberId={memberId} goal={goal} canManage={Boolean(canManage)} updates={kpiUpdatesByGoal.get(goal.id) ?? []} actorNames={kpiActorNames}/>}
      </article>;
    })}</div> : <div className="empty-state lead-empty"><b>No KPI goals set yet</b><span>Managers can define goals for this department. Employees can see their own goals and progress.</span></div>}
  </section>
  <div className="team-detail-grid"><section className="card leads-card"><div className="leads-heading"><div><h2>Assigned work</h2><p>Latest 30 assigned tasks · counts above include all assigned work</p></div><a href={`/workspace/tasks?organization=${organizationId}`}>Open tasks →</a></div>{tasks?.length ? <div className="table-scroll"><table className="lead-table"><thead><tr><th>Task</th><th>Project</th><th>Priority</th><th>Status</th><th>Due</th></tr></thead><tbody>{tasks.map((task) => <tr key={task.id}><td><b>{task.title}</b></td><td>{task.project_id ? projects.get(task.project_id) ?? "Project" : "—"}</td><td><span className={`stage-pill stage-${task.priority}`}>{task.priority}</span></td><td><span className={`stage-pill stage-${task.status}`}>{taskLabels[task.status] ?? task.status}</span></td><td>{dateLabel(task.due_at)}</td></tr>)}</tbody></table></div> : <div className="empty-state lead-empty"><b>No assigned tasks</b><span>Assign tasks from the Tasks page to see work here.</span></div>}</section>
  <aside className="card team-performance-card"><div className="leads-heading"><div><h2>Performance check-in</h2><p>Manager-entered monthly feedback</p></div><ShieldCheck size={16}/></div>{canManage ? <><p className="performance-privacy-note">Private to organization owners/admins and members explicitly granted this permission. Use evidence-based feedback: 1 = support needed, 3 = meeting expectations, 5 = strong impact. Notes are for coaching, not automated employment decisions.</p><form action={saveTeamPerformanceReview} className="performance-review-form"><input type="hidden" name="organization_id" value={organizationId}/><input type="hidden" name="member_id" value={memberId}/><label>Review month<input type="month" name="review_month" required defaultValue={selectedMonth}/></label><div className="performance-score-grid">{([["delivery_score", "Delivery"], ["communication_score", "Communication"], ["ownership_score", "Ownership"], ["client_care_score", "Client care"]] as const).map(([field, label]) => <label key={field}>{label}<select name={field} required defaultValue={reviewForMonth?.[field] ?? 3}>{[1, 2, 3, 4, 5].map((score) => <option key={score} value={score}>{score} / 5</option>)}</select></label>)}</div><label>Highlights<textarea name="highlights" maxLength={3000} rows={3} defaultValue={reviewForMonth?.highlights ?? ""} placeholder="Specific outcomes and strengths…"/></label><label>Growth focus<textarea name="growth_focus" maxLength={3000} rows={3} defaultValue={reviewForMonth?.growth_focus ?? ""} placeholder="Support or skills to build next…"/></label><label>Private manager notes<textarea name="manager_notes" maxLength={3000} rows={3} defaultValue={reviewForMonth?.manager_notes ?? ""} placeholder="Context for the next coaching conversation…"/></label><button className="primary-button" type="submit">Save monthly check-in</button></form><div className="performance-history"><h3>Recent check-ins</h3>{reviews?.length ? reviews.slice(0, 6).map((review) => <div className="performance-history-row" key={review.id}><div><b>{monthLabel(review.period_start.slice(0, 7))}</b><small>Delivery {review.delivery_score} · Communication {review.communication_score} · Ownership {review.ownership_score} · Client care {review.client_care_score}</small></div><a href={`${target}&month=${review.period_start.slice(0, 7)}`}>Edit</a></div>) : <p className="finance-empty">No check-ins recorded yet.</p>}</div></> : <div className="performance-restricted"><ShieldCheck size={18}/><b>Private management information</b><span>This member profile shows workload only. Performance feedback is available to organization managers with the performance permission.</span></div>}</aside></div>
  <footer className="footer"><span>© 2026 Let’s Go Central</span><span>Team workload and private reviews stay within {org.name}</span></footer></div></section></main>;
}
