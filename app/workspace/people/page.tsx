import { redirect } from "next/navigation";
import { ArrowRight, CalendarClock, CheckCircle2, Clock3, FileText, Gauge, ShieldCheck, WalletCards } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { resolveOrganizationMembership } from "@/lib/organizations/membership.mjs";
import { PeopleSubnav } from "./PeopleSubnav";
import { recordAttendance } from "../attendance/actions";
import { LiveHours, LiveHoursTotal } from "../attendance/live-hours";
import { AttendanceTeamRoster } from "./AttendanceTeamRoster";
import { dashboardAttendanceStatus } from "@/lib/attendance/dashboard-status.mjs";
import { formatPayrollAmount, summarizePayroll, type PayrollAmounts } from "@/lib/payroll/run-summary.mjs";
import { PayrollRunSummary } from "./PayrollRunSummary";
import { DashboardRefresh } from "./DashboardRefresh";

type OrganizationInfo = { name: string; timezone: string; slug: string; currency: string } | { name: string; timezone: string; slug: string; currency: string }[] | null;
type Membership = { organization_id: string; role: string; organizations: OrganizationInfo };
function organization(row: Membership) { return Array.isArray(row.organizations) ? row.organizations[0] : row.organizations; }
function orgName(row: Membership) { return organization(row)?.name ?? "Agency workspace"; }
function dayInTimezone(timezone: string) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: timezone, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
}
function dateLabel(value: string, timezone: string) {
  return new Intl.DateTimeFormat("en-IN", { dateStyle: "full", timeZone: timezone }).format(new Date(`${value}T12:00:00`));
}

export default async function PeopleHub({ searchParams }: { searchParams: Promise<{ organization?: string }> }) {
  const params = await searchParams;
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const { data: rows } = await supabase.from("org_members").select("organization_id,role,organizations(name,timezone,slug,currency)").eq("user_id", user.id).eq("status", "active");
  const memberships = (rows ?? []) as unknown as Membership[];
  const membership = resolveOrganizationMembership(memberships, params.organization);
  if (!membership) redirect("/workspace");
  const orgId = membership.organization_id;
  const timezone = organization(membership)?.timezone || "UTC";
  const today = dayInTimezone(timezone);
  const todayWeekday = new Date(`${today}T12:00:00Z`).getUTCDay();
  const [attendancePermission, leavePermission, payrollPermission, documentPermission, kpiPermission] = await Promise.all([
    supabase.rpc("has_org_permission", { target_org: orgId, permission_key: "hr.attendance.manage" }),
    supabase.rpc("has_org_permission", { target_org: orgId, permission_key: "hr.leave.manage" }),
    supabase.rpc("has_org_permission", { target_org: orgId, permission_key: "hr.payroll.manage" }),
    supabase.rpc("has_org_permission", { target_org: orgId, permission_key: "hr.documents.manage" }),
    supabase.rpc("has_org_permission", { target_org: orgId, permission_key: "team.performance.manage" }),
  ]);
  const canManageAttendance = Boolean(attendancePermission.data);
  const canManageLeave = Boolean(leavePermission.data);
  const canManagePayroll = Boolean(payrollPermission.data);
  const canManageDocuments = Boolean(documentPermission.data);
  const canManageKpis = Boolean(kpiPermission.data);
  let pendingLeaveQuery = supabase.from("leave_requests").select("id", { count: "exact", head: true }).eq("organization_id", orgId).eq("status", "pending");
  if (!canManageLeave) pendingLeaveQuery = pendingLeaveQuery.eq("member_id", user.id);
  const [myAttendanceResult, attendanceCountResult, activeMembersResult, teamAttendanceResult, teamShiftsResult, pendingLeaveResult, leaveTodayResult, correctionsResult, payrollResult, shiftResult, organizationHolidayResult] = await Promise.all([
    supabase.from("attendance_days").select("id,work_date,checked_in_at,checked_out_at").eq("organization_id", orgId).eq("member_id", user.id).eq("work_date", today).maybeSingle(),
    canManageAttendance ? supabase.from("attendance_days").select("id", { count: "exact", head: true }).eq("organization_id", orgId).eq("work_date", today).not("checked_in_at", "is", null).is("checked_out_at", null) : Promise.resolve({ count: null, error: null }),
    canManageAttendance ? supabase.from("org_members").select("user_id,department").eq("organization_id", orgId).eq("status", "active").neq("role", "client") : Promise.resolve({ data: [], error: null }),
    canManageAttendance ? supabase.from("attendance_days").select("member_id,checked_in_at,checked_out_at,late_minutes").eq("organization_id", orgId).eq("work_date", today) : Promise.resolve({ data: [], error: null }),
    canManageAttendance ? supabase.from("employee_shift_schedules").select("member_id,weekday,is_working_day,starts_at,ends_at,break_minutes,effective_from").eq("organization_id", orgId).eq("weekday", todayWeekday).lte("effective_from", today).order("effective_from", { ascending: false }) : Promise.resolve({ data: [], error: null }),
    pendingLeaveQuery,
    canManageLeave ? supabase.from("leave_requests").select("member_id").eq("organization_id", orgId).eq("status", "approved").lte("start_date", today).gte("end_date", today) : Promise.resolve({ data: [], error: null }),
    canManageAttendance ? supabase.from("attendance_corrections").select("id", { count: "exact", head: true }).eq("organization_id", orgId).eq("status", "pending") : Promise.resolve({ count: null, error: null }),
    canManagePayroll ? supabase.from("payroll_runs").select("id,period_start,period_end,status,created_at").eq("organization_id", orgId).order("period_start", { ascending: false }).limit(1).maybeSingle() : Promise.resolve({ data: null, error: null }),
    supabase.from("employee_shift_schedules").select("is_working_day,starts_at,ends_at,break_minutes").eq("organization_id", orgId).eq("member_id", user.id).eq("weekday", todayWeekday).lte("effective_from", today).order("effective_from", { ascending: false }).limit(1).maybeSingle(),
    supabase.from("organization_holidays").select("title").eq("organization_id", orgId).eq("holiday_date", today).eq("active", true).maybeSingle(),
  ]);
  const mine = myAttendanceResult.data;
  const pendingLeaves = pendingLeaveResult.count ?? 0;
  const attendanceCount = attendanceCountResult.count;
  const activeMembers = activeMembersResult.data ?? [];
  const teamAttendance = teamAttendanceResult.data ?? [];
  const attendancePulseReady = !activeMembersResult.error && !teamAttendanceResult.error && !teamShiftsResult.error && !organizationHolidayResult.error;
  type TeamShift = { member_id: string; weekday: number; is_working_day: boolean; starts_at: string | null; ends_at: string | null; break_minutes: number; effective_from: string };
  const latestShiftByMember = new Map<string, TeamShift>();
  for (const shift of (teamShiftsResult.data ?? []) as TeamShift[]) if (!latestShiftByMember.has(shift.member_id)) latestShiftByMember.set(shift.member_id, shift);
  const organizationHoliday = organizationHolidayResult.data?.title ?? null;
  const scheduledToday = organizationHoliday ? 0 : activeMembers.filter((member) => latestShiftByMember.get(member.user_id)?.is_working_day).length;
  const activeMemberIds = new Set(activeMembers.map((member) => member.user_id));
  const activeTeamAttendance = teamAttendance.filter((entry) => activeMemberIds.has(entry.member_id));
  const checkedInMembers = new Set(activeTeamAttendance.filter((entry) => entry.checked_in_at).map((entry) => entry.member_id));
  const checkedOutToday = activeTeamAttendance.filter((entry) => entry.checked_in_at && entry.checked_out_at).length;
  const lateToday = activeTeamAttendance.filter((entry) => Number(entry.late_minutes ?? 0) > 0).length;
  const onLeaveMembers = new Set((leaveTodayResult.data ?? []).map((entry) => entry.member_id));
  const leaveTodayCount = canManageLeave && !leaveTodayResult.error ? onLeaveMembers.size : null;
  const attendanceFollowUpReady = attendancePulseReady && (!canManageLeave || !leaveTodayResult.error);
  const scheduledNotStarted = organizationHoliday ? 0 : activeMembers.filter((member) => latestShiftByMember.get(member.user_id)?.is_working_day && !checkedInMembers.has(member.user_id) && !onLeaveMembers.has(member.user_id)).length;
  const { data: rosterProfiles, error: rosterProfilesError } = canManageAttendance && activeMembers.length
    ? await supabase.from("profiles").select("id,full_name").in("id", activeMembers.map((member) => member.user_id))
    : { data: [], error: null };
  const rosterNames = new Map((rosterProfiles ?? []).map((profile) => [profile.id, profile.full_name]));
  const attendanceByMember = new Map(activeTeamAttendance.map((entry) => [entry.member_id, entry]));
  const rosterRows = activeMembers.map((member) => {
    const shift = latestShiftByMember.get(member.user_id);
    const entry = attendanceByMember.get(member.user_id);
    const checkedInAt = entry?.checked_in_at ?? null;
    const checkedOutAt = entry?.checked_out_at ?? null;
    const shiftLabel = organizationHoliday ? "Organization holiday" : !shift ? "Unassigned" : !shift.is_working_day ? "Day off"
      : `${shift.starts_at?.slice(0, 5) ?? "—"}–${shift.ends_at?.slice(0, 5) ?? "—"} · ${shift.break_minutes}m break`;
    return {
      id: member.user_id, name: rosterNames.get(member.user_id) || "Team member", department: member.department || "Unassigned",
      shift: shiftLabel, checkedInAt, checkedOutAt, lateMinutes: entry?.late_minutes ?? null,
      status: dashboardAttendanceStatus({ checkedInAt, checkedOutAt, onLeave: onLeaveMembers.has(member.user_id), holiday: Boolean(organizationHoliday), shift: shift ? { isWorkingDay: shift.is_working_day } : null }),
    };
  }).sort((a, b) => a.name.localeCompare(b.name));
  const correctionsCount = correctionsResult.count;
  const latestPayroll = payrollResult.data;
  const latestPayrollEntries: PayrollAmounts[] = [];
  let payrollEntriesError = false;
  if (canManagePayroll && latestPayroll) {
    const pageSize = 500;
    for (let offset = 0; ; offset += pageSize) {
      const { data, error } = await supabase.from("payroll_entries")
        .select("currency,base_salary,monthly_allowance,bonus_paid,other_additions,deductions,net_pay")
        .eq("organization_id", orgId).eq("payroll_run_id", latestPayroll.id)
        .order("id").range(offset, offset + pageSize - 1);
      if (error) { payrollEntriesError = true; break; }
      latestPayrollEntries.push(...(data ?? []));
      if ((data ?? []).length < pageSize) break;
    }
  }
  const payrollGroups = summarizePayroll(latestPayrollEntries);
  const singlePayrollGroup = payrollGroups.length === 1 ? payrollGroups[0] : null;
  const todayShift = shiftResult.data;
  const shiftSummary = organizationHoliday
    ? `${organizationHoliday} · organization holiday`
    : todayShift
    ? todayShift.is_working_day
      ? `${todayShift.starts_at?.slice(0, 5)}–${todayShift.ends_at?.slice(0, 5)} · ${todayShift.break_minutes} min break`
      : "Day off"
    : "No shift assigned yet";
  const cards = [
    { title: "Attendance & shifts", detail: canManageAttendance ? "Team check-ins, shift timing, correction requests and hours." : "Your daily check-in, shift details and attendance history.", href: `/workspace/attendance?organization=${orgId}`, icon: CalendarClock },
    { title: "Leave & time off", detail: canManageLeave ? "Approvals, balances, holiday calendar and leave policies." : "Request time off and follow your available balance and approvals.", href: `/workspace/leave?organization=${orgId}`, icon: FileText },
    { title: "HR documents", detail: canManageDocuments ? "Private employee files, contracts and shared documents." : "Documents that HR has shared with your account.", href: `/workspace/people/documents?organization=${orgId}`, icon: ShieldCheck },
    { title: "Payroll, salary & bank", detail: canManagePayroll ? "Monthly payroll runs, salary history and protected bank details." : "Your published pay statements and compensation history.", href: `/workspace/people/payroll?organization=${orgId}`, icon: WalletCards },
  ];
  const attention = [
    canManageLeave && (pendingLeaves > 0 ? { label: `${pendingLeaves} leave request${pendingLeaves === 1 ? "" : "s"} need review`, href: `/workspace/leave?organization=${orgId}`, kind: "Review queue" } : null),
    canManageAttendance && (correctionsCount && correctionsCount > 0 ? { label: `${correctionsCount} attendance correction${correctionsCount === 1 ? "" : "s"} need review`, href: `/workspace/attendance?organization=${orgId}`, kind: "Review queue" } : null),
    canManagePayroll && (!latestPayroll ? { label: "No payroll run has been created yet", href: `/workspace/people/payroll?organization=${orgId}`, kind: "Payroll setup" } : latestPayroll.status === "draft" ? { label: "The latest payroll run is still a draft", href: `/workspace/people/payroll?organization=${orgId}`, kind: "Payroll review" } : null),
  ].filter((item): item is { label: string; href: string; kind: string } => Boolean(item));
  const returnTo = `/workspace/people?organization=${orgId}`;

  return <main className="app-shell">
    <aside className="sidebar"><a className="brand" href="/workspace"><span className="brand-name">LET’S GO.</span><span className="brand-sub">CENTRAL OS</span></a><div className="org-switch"><span className="org-mark">LG</span><span className="org-copy"><b>{orgName(membership)}</b><small>{membership.role}</small></span></div><div className="nav-caption">WORKSPACE</div><nav aria-label="Main navigation"><a className="nav-link" href={`/workspace?organization=${orgId}`}>Overview</a><a className="nav-link" href={`/workspace/tasks?organization=${orgId}`}>My tasks</a><a className="nav-link" href={`/workspace/team?organization=${orgId}`}>{canManageKpis ? "Team & KPIs" : "My KPIs"}</a><a className="nav-link active" href={`/workspace/people?organization=${orgId}`}>Attendance & Payroll</a></nav><div className="sidebar-bottom"><div className="profile"><div className="avatar avatar-dark">{(user.email ?? "LG").slice(0, 2).toUpperCase()}</div><div><b>{user.email}</b><small>{membership.role}</small></div><form action="/auth/signout" method="post"><button className="signout-inline" aria-label="Sign out">↗</button></form></div></div></aside>
    <section className="main-area"><header className="topbar"><div className="breadcrumbs"><span>{orgName(membership)}</span><span className="slash">/</span><b>Attendance & Payroll</b><span className="live-label">People operations</span></div><span className="signed-in-as">{user.email}</span></header>
      <div id="main-content" tabIndex={-1} className="content-wrap people-dashboard">
        <section className="people-welcome"><div><div className="eyebrow">PEOPLE OPERATIONS · {membership.role.toUpperCase()}</div><h1>{canManageAttendance || canManageLeave || canManagePayroll ? "Founder & HR dashboard" : "Your people workspace"}</h1><p>{dateLabel(today, timezone)} <span>·</span> Attendance, shifts, leave, payroll, and employee records in one workspace.</p></div><a className="primary-button" href={`/workspace/attendance?organization=${orgId}`}>Open attendance <ArrowRight size={15}/></a></section>
        <PeopleSubnav organizationId={orgId} active="overview"/>
        {canManageAttendance && <div className="people-refresh"><DashboardRefresh/></div>}

        <section className="people-checkin card" aria-label="Today’s attendance">
          <div className="people-checkin-copy"><span className="people-checkin-icon"><Clock3 size={18}/></span><div><span className="people-overline">YOUR WORKDAY</span><h2>{mine?.checked_out_at ? "Workday complete" : mine?.checked_in_at ? "You’re checked in" : "Ready to start your day?"}</h2><p>{mine?.checked_in_at ? "Live time from your check-in. Your attendance stays in this organization’s timezone." : "Check in when your workday begins. You can check out from here or the Attendance tab."}</p><p className="people-shift-note"><b>Today’s shift</b><span>{shiftSummary}</span></p></div></div>
          <div className="people-live-time">{mine?.checked_in_at ? <><LiveHours checkedInAt={mine.checked_in_at} checkedOutAt={mine.checked_out_at}/><small>{mine.checked_out_at ? "Recorded hours today" : "Live hours today"}</small></> : <><b>—</b><small>Not checked in</small></>}</div>
          <div className="people-checkin-action">{!mine?.checked_in_at ? <form action={recordAttendance}><input type="hidden" name="organization_id" value={orgId}/><input type="hidden" name="action_name" value="check_in"/><input type="hidden" name="return_to" value={returnTo}/><button className="primary-button" type="submit">Check in</button></form> : !mine.checked_out_at ? <form action={recordAttendance}><input type="hidden" name="organization_id" value={orgId}/><input type="hidden" name="action_name" value="check_out"/><input type="hidden" name="return_to" value={returnTo}/><button className="primary-button" type="submit">Check out</button></form> : <span className="people-done"><CheckCircle2 size={16}/> Day complete</span>}<a href={`/workspace/attendance?organization=${orgId}`}>View details</a></div>
        </section>

        <section className="metrics-grid people-metrics" aria-label="People operations overview">
          <article className="metric card"><div className="metric-top"><span>{canManageAttendance ? "Currently checked in" : "Today’s attendance"}</span><span className="metric-icon"><CalendarClock size={16}/></span></div><div className="metric-value">{canManageAttendance ? attendanceCount ?? "—" : mine?.checked_in_at ? "Checked in" : "Not started"}</div><div className="live-metric-detail">{canManageAttendance ? "Active workday check-ins right now" : mine?.checked_in_at ? "Your workday is on record" : "Your check-in is ready above"}</div></article>
          <article className="metric card"><div className="metric-top"><span>{canManageLeave ? "On approved leave" : "My pending requests"}</span><span className="metric-icon"><FileText size={16}/></span></div><div className="metric-value">{canManageLeave ? leaveTodayCount ?? "—" : pendingLeaves}</div><div className="live-metric-detail">{canManageLeave ? "Employees with approved leave today" : "Your requests awaiting a decision"}</div></article>
          {canManageAttendance && <article className="metric card"><div className="metric-top"><span>Corrections to review</span><span className="metric-icon"><Gauge size={16}/></span></div><div className="metric-value">{correctionsCount ?? "—"}</div><div className="live-metric-detail">Employee-submitted time corrections</div></article>}
          {canManageAttendance && <article className="metric card"><div className="metric-top"><span>Active team members</span><span className="metric-icon"><ShieldCheck size={16}/></span></div><div className="metric-value">{activeMembers.length}</div><div className="live-metric-detail">People in this organization, excluding client accounts</div></article>}
          {canManagePayroll && <article className="metric card"><div className="metric-top"><span>Latest payroll run</span><span className="metric-icon"><WalletCards size={16}/></span></div><div className="metric-value people-status-value">{latestPayroll?.status ?? "Not started"}</div><div className="live-metric-detail">{latestPayroll ? `Period begins ${latestPayroll.period_start}` : "Start a monthly run in Payroll"}</div></article>}
          {canManagePayroll && latestPayroll && <article className="metric card"><div className="metric-top"><span>Latest run net total</span><span className="metric-icon"><WalletCards size={16}/></span></div><div className="metric-value">{payrollEntriesError ? "—" : singlePayrollGroup ? formatPayrollAmount(singlePayrollGroup.net_pay, singlePayrollGroup.currency) : payrollGroups.length > 1 ? "Multiple currencies" : "No entries"}</div><div className="live-metric-detail">{payrollEntriesError ? "Totals unavailable" : `${(latestPayrollEntries ?? []).length} employee entries · ${latestPayroll.status} snapshot`}</div></article>}
        </section>

        {canManageAttendance && <section className="card people-attendance-pulse" aria-label="Today's team attendance pulse">
          <div className="people-section-heading"><div><h2>Today’s attendance pulse</h2><p>{dateLabel(today, timezone)} · {organizationHoliday ? `${organizationHoliday} · organization holiday` : `live team coverage in ${timezone}`}</p></div><a href={`/workspace/attendance?organization=${orgId}`}>Open attendance <ArrowRight size={14}/></a></div>
          <div className="people-pulse-grid">
            <div><span>Scheduled today</span><b>{attendancePulseReady ? scheduledToday : "—"}</b><small>Active team shifts</small></div>
            <div><span>Checked in</span><b>{attendancePulseReady ? checkedInMembers.size : "—"}</b><small>Started their workday</small></div>
            <div><span>Not checked in</span><b className={attendanceFollowUpReady && scheduledNotStarted ? "people-pulse-alert" : ""}>{attendanceFollowUpReady ? scheduledNotStarted : "—"}</b><small>Scheduled shift not started</small></div>
            <div><span>Completed today</span><b>{attendancePulseReady ? checkedOutToday : "—"}</b><small>Checked in and out</small></div>
            <div><span>Late arrivals</span><b className={attendancePulseReady && lateToday ? "people-pulse-alert" : ""}>{attendancePulseReady ? lateToday : "—"}</b><small>Beyond the shift grace period</small></div>
            <div><span>Team hours today</span><LiveHoursTotal rows={activeTeamAttendance.map((entry) => ({ checkedInAt: entry.checked_in_at, checkedOutAt: entry.checked_out_at }))} unavailable={!attendancePulseReady}/><small>Elapsed time across active employees</small></div>
          </div>
          <p className="data-note role-note">A missing check-in is a follow-up signal, not an absence decision. Approved leave and exceptions should be reviewed before taking action.</p>
        </section>}

        {canManageAttendance && <AttendanceTeamRoster rows={rosterRows} timezone={timezone} unavailable={!attendancePulseReady || Boolean(rosterProfilesError) || (canManageLeave && Boolean(leaveTodayResult.error))}/>}
        {canManagePayroll && latestPayroll && <PayrollRunSummary entries={latestPayrollEntries ?? []} status={latestPayroll.status} href={`/workspace/people/payroll?organization=${orgId}&run=${latestPayroll.id}`} unavailable={Boolean(payrollEntriesError)}/>}

        <div className="people-dashboard-grid">
          <section className="card people-module-card"><div className="people-section-heading"><div><h2>People workspace</h2><p>Choose a workspace to continue.</p></div></div><div className="people-module-grid">{cards.map(({ title, detail, href, icon: Icon }) => <a className="people-module-link" href={href} key={title}><span className="metric-icon"><Icon size={17}/></span><span className="people-module-copy"><b>{title}</b><small>{detail}</small></span><ArrowRight size={15}/></a>)}</div></section>
          <aside className="card people-attention-card"><div className="people-section-heading"><div><h2>{canManageLeave || canManageAttendance || canManagePayroll ? "Needs your attention" : "Your next steps"}</h2><p>{canManageLeave || canManageAttendance || canManagePayroll ? "A short list of items to follow up." : "Your personal people tools."}</p></div></div>{attention.length ? <div className="people-attention-list">{attention.map((item) => <a className="people-attention-item" href={item.href} key={item.label}><span className="people-attention-dot"/><span><b>{item.label}</b><small>{item.kind}</small></span><ArrowRight size={14}/></a>)}</div> : <div className="people-clear-state"><CheckCircle2 size={19}/><b>You’re all caught up</b><span>{canManageLeave || canManageAttendance || canManagePayroll ? "No pending HR or payroll items need attention." : "Check your attendance, leave balance or shared documents."}</span></div>}</aside>
        </div>
        <section className="card leads-card people-kpi-link"><div className="leads-heading"><div><h2>{canManageKpis ? "Employee work & KPI tracking" : "Your work & KPI scorecard"}</h2><p>{canManageKpis ? "See department scorecards, task progress and on-time delivery. Compensation decisions remain human-reviewed." : "Review your department goals, task progress and on-time delivery. Your manager’s private notes stay restricted."}</p></div><a href={canManageKpis ? `/workspace/team?organization=${orgId}` : `/workspace/team/${user.id}?organization=${orgId}`}>{canManageKpis ? "Open team KPIs" : "Open my scorecard"} <ArrowRight size={14}/></a></div></section>
        <footer className="footer"><span>© 2026 Let’s Go Central</span><span>Private HR and payroll details remain role restricted</span></footer>
      </div>
    </section>
  </main>;
}
