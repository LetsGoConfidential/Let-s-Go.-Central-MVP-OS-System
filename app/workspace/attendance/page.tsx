import { WorkspaceNav } from "@/app/workspace/WorkspaceNav";
import { redirect } from "next/navigation";
import { Clock3 } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { resolveOrganizationMembership } from "@/lib/organizations/membership.mjs";
import { PeopleSubnav } from "../people/PeopleSubnav";
import { recordAttendance, requestAttendanceCorrection, reviewAttendanceCorrection } from "./actions";
import { AttendancePolicyCard } from "./AttendancePolicyCard";
import { WeeklyShiftEditor } from "./WeeklyShiftEditor";
import { LiveHours, LiveHoursTable } from "./live-hours";
import { AttendanceRosterTable } from "./roster-table";

type OrganizationInfo = { name: string; timezone: string } | { name: string; timezone: string }[] | null;
type Membership = { organization_id: string; role: string; organizations: OrganizationInfo };
function organization(row: Membership) { return Array.isArray(row.organizations) ? row.organizations[0] : row.organizations; }
const orgName = (row: Membership) => organization(row)?.name ?? "Agency workspace";
const dateTime = (value: string | null, timezone: string) => value ? new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeStyle: "short", timeZone: timezone }).format(new Date(value)) : "—";
const dateLabel = (value: string) => new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeZone: "UTC" }).format(new Date(`${value}T12:00:00Z`));
const monthHours = (seconds: number) => new Intl.NumberFormat("en-IN", { maximumFractionDigits: 1 }).format(seconds / 3600);

export default async function AttendancePage({ searchParams }: { searchParams: Promise<{ organization?: string; month?: string; recorded?: string; correctionSubmitted?: string; correctionReviewed?: string; shiftSaved?: string; policySaved?: string; error?: string }> }) {
  const params = await searchParams;
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const { data: raw } = await supabase.from("org_members").select("organization_id,role,organizations(name,timezone)").eq("user_id", user.id).eq("status", "active");
  const memberships = (raw ?? []) as unknown as Membership[];
  const membership = resolveOrganizationMembership(memberships, params.organization);
  if (!membership) redirect("/workspace");
  const orgId = membership.organization_id;
  const timezone = organization(membership)?.timezone ?? "UTC";
  const orgToday = new Intl.DateTimeFormat("en-CA", { timeZone: timezone, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
  const requestedMonth = params.month && /^\d{4}-(0[1-9]|1[0-2])$/.test(params.month) ? params.month : orgToday.slice(0, 7);
  const monthStart = `${requestedMonth}-01`;
  const oldestCorrectionDay = new Date(`${orgToday}T12:00:00Z`);
  oldestCorrectionDay.setUTCDate(oldestCorrectionDay.getUTCDate() - 90);
  const oldestCorrectionDate = oldestCorrectionDay.toISOString().slice(0, 10);
  const [{ data: canManage }, { data: records }, { data: corrections }, { data: mineRecords }, { data: shifts }, { data: attendancePolicy }, { data: rawMonthlySummary }, { data: todayAttendance }, { data: organizationHoliday }] = await Promise.all([
    supabase.rpc("has_org_permission", { target_org: orgId, permission_key: "hr.attendance.manage" }),
    supabase.from("attendance_days").select("id,member_id,work_date,checked_in_at,checked_out_at,scheduled_start_at,late_grace_minutes_at_checkin,late_minutes").eq("organization_id", orgId).order("work_date", { ascending: false }).limit(60),
    supabase.from("attendance_corrections").select("id,attendance_id,member_id,proposed_check_in,proposed_check_out,reason,status,created_at").eq("organization_id", orgId).order("created_at", { ascending: false }).limit(100),
    supabase.from("attendance_days").select("id,work_date,checked_in_at,checked_out_at,scheduled_start_at,late_grace_minutes_at_checkin,late_minutes").eq("organization_id", orgId).eq("member_id", user.id).gte("work_date", oldestCorrectionDate).lte("work_date", orgToday).order("work_date", { ascending: false }).limit(100),
    supabase.from("employee_shift_schedules").select("id,member_id,weekday,is_working_day,starts_at,ends_at,break_minutes,effective_from").eq("organization_id", orgId).lte("effective_from", orgToday).order("effective_from", { ascending: false }),
    supabase.from("attendance_policies").select("late_grace_minutes").eq("organization_id", orgId).maybeSingle(),
    supabase.rpc("attendance_month_summary", { target_org: orgId, target_month: monthStart }),
    supabase.from("attendance_days").select("member_id,checked_in_at,checked_out_at,late_minutes").eq("organization_id", orgId).eq("work_date", orgToday),
    supabase.from("organization_holidays").select("title").eq("organization_id", orgId).eq("holiday_date", orgToday).eq("active", true).maybeSingle(),
  ]);
  const monthlySummary = (rawMonthlySummary ?? []) as { member_id: string; days_present: number; completed_days: number; elapsed_seconds: number; late_days: number }[];
  const attendanceIds = [...new Set((corrections ?? []).map((row) => row.attendance_id))];
  const { data: correctionDays } = attendanceIds.length
    ? await supabase.from("attendance_days").select("id,work_date,checked_in_at,checked_out_at").eq("organization_id", orgId).in("id", attendanceIds)
    : { data: [] };
  const currentByAttendance = new Map((correctionDays ?? []).map((row) => [row.id, row]));
  const { data: activeMembers } = canManage ? await supabase.from("org_members").select("user_id,department").eq("organization_id", orgId).eq("status", "active").neq("role", "client").order("department") : { data: [] };
  const ids = canManage ? [...new Set([...(records ?? []).map((row) => row.member_id), ...(corrections ?? []).map((row) => row.member_id), ...(shifts ?? []).map((row) => row.member_id), ...monthlySummary.map((row) => row.member_id), ...(activeMembers ?? []).map((member) => member.user_id)])] : [];
  const { data: profiles } = ids.length ? await supabase.from("profiles").select("id,full_name").in("id", ids) : { data: [] };
  const names = new Map((profiles ?? []).map((profile) => [profile.id, profile.full_name || "Team member"]));
  const scheduleByMemberWeekday = new Map<string, (typeof shifts extends (infer T)[] | null ? T : never)>();
  for (const shift of shifts ?? []) {
    const key = `${shift.member_id}:${shift.weekday}`;
    if (!scheduleByMemberWeekday.has(key)) scheduleByMemberWeekday.set(key, shift);
  }
  const currentShifts = [...scheduleByMemberWeekday.values()];
  const todayWeekday = new Date(`${orgToday}T12:00:00Z`).getUTCDay();
  const myShift = scheduleByMemberWeekday.get(`${user.id}:${todayWeekday}`);
  const lateGraceMinutes = attendancePolicy?.late_grace_minutes ?? 10;
  // Leave details require their own permission even when attendance is managed.
  const { data: canManageLeave } = canManage
    ? await supabase.rpc("has_org_permission", { target_org: orgId, permission_key: "hr.leave.manage" })
    : { data: false };
  const { data: approvedLeaves, error: leaveError } = canManageLeave
    ? await supabase.from("leave_requests").select("member_id,duration,half_day_part")
      .eq("organization_id", orgId).eq("status", "approved")
      .lte("start_date", orgToday).gte("end_date", orgToday)
    : { data: [], error: null };
  const leaveByMember = new Map((approvedLeaves ?? []).map((leave) => [leave.member_id, leave]));
  const monthlyHours = monthlySummary.reduce((total, row) => total + Number(row.elapsed_seconds), 0);
  const monthlyPresentDays = monthlySummary.reduce((total, row) => total + Number(row.days_present), 0);
  const monthlyLateDays = monthlySummary.reduce((total, row) => total + Number(row.late_days), 0);
  const myMonthlySummary = monthlySummary.find((row) => row.member_id === user.id);
  const monthlySummaryByMember = new Map(monthlySummary.map((row) => [row.member_id, row]));
  const monthLabel = new Intl.DateTimeFormat("en-IN", { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${monthStart}T12:00:00Z`));
  // The team table is intentionally capped. Use the employee-scoped history for
  // today's check-in state so a large organization's list cannot hide it.
  const mine = (mineRecords ?? []).find((row) => row.work_date === orgToday);
  const pendingDayIds = new Set((corrections ?? []).filter((row) => row.status === "pending").map((row) => row.attendance_id));
  const correctionCandidates = (mineRecords ?? []).filter((row) => !pendingDayIds.has(row.id));
  const message = params.recorded ? params.recorded === "check_in" ? "You are checked in for today." : "Your check-out time was recorded."
    : params.correctionSubmitted ? "Your attendance correction was sent to HR for review."
      : params.correctionReviewed ? `Attendance correction ${params.correctionReviewed}.`
      : params.shiftSaved ? "Weekly employee roster saved."
        : params.policySaved ? "Attendance policy updated for new check-ins."
        : params.error === "forbidden" ? "Your role does not have the HR attendance permission for this action."
          : params.error === "shift-invalid" ? "Check the shift day, times, break length, and effective date."
            : params.error === "policy-invalid" ? "Grace period must be a whole number between 0 and 180 minutes."
              : params.error === "policy" ? "The attendance policy could not be saved."
          : params.error ? "That attendance update could not be saved. Check the workday, times, and request status."
            : null;
  const success = Boolean(params.recorded || params.correctionSubmitted || params.correctionReviewed || params.shiftSaved || params.policySaved);

  return <main className="app-shell">
    <aside className="sidebar"><a className="brand" href="/workspace"><span className="brand-name">LET’S GO.</span><span className="brand-sub">CENTRAL OS</span></a><div className="org-switch"><span className="org-mark">LG</span><span className="org-copy"><b>{orgName(membership)}</b><small>{membership.role}</small></span></div><div className="nav-caption">WORKSPACE</div><WorkspaceNav organizationId={orgId} active="attendance"/><div className="sidebar-bottom"><div className="profile"><div className="avatar avatar-dark">{(user.email ?? "LG").slice(0, 2).toUpperCase()}</div><div><b>{user.email}</b><small>{membership.role}</small></div><form action="/auth/signout" method="post"><button className="signout-inline" aria-label="Sign out">↗</button></form></div></div></aside>
    <section className="main-area"><header className="topbar"><div className="breadcrumbs"><span>{orgName(membership)}</span><span className="slash">/</span><b>Attendance</b><span className="live-label">People operations</span></div><span className="signed-in-as">{user.email}</span></header>
      <div id="main-content" tabIndex={-1} className="content-wrap"><section className="welcome-row"><div><div className="eyebrow">EMPLOYEE SELF-SERVICE</div><h1>Attendance &amp; shifts</h1><p>Record your workday and request a correction when a recorded time needs review. Dates and times use {timezone}.</p></div><Clock3 size={20}/></section><PeopleSubnav organizationId={orgId} active="attendance"/>
        <section className="card leads-card attendance-month-card" aria-labelledby="attendance-month-title">
          <div className="leads-heading attendance-month-heading"><div><h2 id="attendance-month-title">{canManage ? "Team monthly attendance" : "My monthly attendance"}</h2><p>{monthLabel} · {canManage ? "Attendance totals for active team members." : "Your recorded workdays and elapsed time."}</p></div><form method="get" className="attendance-month-filter"><input type="hidden" name="organization" value={orgId}/><label htmlFor="attendance-report-month">Report month</label><div><input id="attendance-report-month" type="month" name="month" defaultValue={requestedMonth}/><button className="primary-button" type="submit">View report</button></div></form></div>
          {canManage ? <>
            <section className="metrics-grid attendance-month-metrics" aria-label="Team attendance totals for selected month">
              <article className="metric card"><div className="metric-top"><span>Employees with attendance</span></div><div className="metric-value">{monthlySummary.filter((row) => Number(row.days_present) > 0).length}</div><div className="live-metric-detail">of {(activeMembers ?? []).length} active team members</div></article>
              <article className="metric card"><div className="metric-top"><span>Recorded workdays</span></div><div className="metric-value">{monthlyPresentDays}</div><div className="live-metric-detail">Across the organization</div></article>
              <article className="metric card"><div className="metric-top"><span>Elapsed team hours</span></div><div className="metric-value">{monthHours(monthlyHours)}</div><div className="live-metric-detail">Includes breaks and live open shifts</div></article>
              <article className="metric card"><div className="metric-top"><span>Late arrivals</span></div><div className="metric-value">{monthlyLateDays}</div><div className="live-metric-detail">Days beyond the saved grace period</div></article>
            </section>
            {(activeMembers ?? []).length ? <div className="table-scroll"><table className="lead-table"><thead><tr><th>Employee</th><th>Department</th><th>Days present</th><th>Completed shifts</th><th>Elapsed hours</th><th>Late arrivals</th></tr></thead><tbody>{(activeMembers ?? []).map((member) => { const summary = monthlySummaryByMember.get(member.user_id); return <tr key={member.user_id}><td><b>{names.get(member.user_id) ?? "Team member"}</b></td><td>{member.department ?? "—"}</td><td>{summary?.days_present ?? 0}</td><td>{summary?.completed_days ?? 0}</td><td>{monthHours(Number(summary?.elapsed_seconds ?? 0))}</td><td>{summary?.late_days ?? 0}</td></tr>; })}</tbody></table></div> : <div className="empty-state">No active team members were found.</div>}
          </> : <section className="metrics-grid attendance-month-metrics" aria-label="My attendance totals for selected month"><article className="metric card"><div className="metric-top"><span>Days present</span></div><div className="metric-value">{myMonthlySummary?.days_present ?? 0}</div><div className="live-metric-detail">Recorded this month</div></article><article className="metric card"><div className="metric-top"><span>Completed shifts</span></div><div className="metric-value">{myMonthlySummary?.completed_days ?? 0}</div><div className="live-metric-detail">Checked in and out</div></article><article className="metric card"><div className="metric-top"><span>Elapsed hours</span></div><div className="metric-value">{monthHours(Number(myMonthlySummary?.elapsed_seconds ?? 0))}</div><div className="live-metric-detail">Includes breaks and live open shifts</div></article><article className="metric card"><div className="metric-top"><span>Late arrivals</span></div><div className="metric-value">{myMonthlySummary?.late_days ?? 0}</div><div className="live-metric-detail">Days beyond the saved grace period</div></article></section>}
          <p className="data-note role-note attendance-month-note">Elapsed time runs from check-in to check-out, includes scheduled breaks, and updates during open shifts. It is a time summary, not a payroll calculation.</p>
        </section>
        {canManage && <section className="card leads-card attendance-roster-card" aria-labelledby="attendance-roster-title">
          <div className="leads-heading"><div><h2 id="attendance-roster-title">Today’s team roster</h2><p>Live shift coverage for {dateLabel(orgToday)} · organization time zone: {timezone}.</p></div><a className="people-roster-link" href={`/workspace/people?organization=${orgId}`}>People operations overview →</a></div>
          {leaveError && <p className="auth-error" role="alert">Approved leave could not be loaded. Refresh to retry.</p>}
          {(activeMembers ?? []).length ? <AttendanceRosterTable timezone={timezone} rows={(activeMembers ?? []).map((member) => {
            const shift = scheduleByMemberWeekday.get(`${member.user_id}:${todayWeekday}`);
            const attendance = (todayAttendance ?? []).find((row) => row.member_id === member.user_id);
            const leave = leaveByMember.get(member.user_id);
            return {
              id: member.user_id,
              employee: names.get(member.user_id) ?? "Team member",
              department: member.department ?? "Unassigned",
              schedule: organizationHoliday?.title ? `Holiday · ${organizationHoliday.title}` : !shift ? "No shift assigned" : shift.is_working_day ? `${shift.starts_at?.slice(0, 5) ?? "—"}–${shift.ends_at?.slice(0, 5) ?? "—"}` : "Day off",
              isScheduled: !organizationHoliday && Boolean(shift?.is_working_day),
              isHoliday: Boolean(organizationHoliday),
              checkedInAt: attendance?.checked_in_at ?? null,
              checkedOutAt: attendance?.checked_out_at ?? null,
              lateMinutes: attendance?.late_minutes ?? 0,
              approvedLeave: leave?.duration === "full_day" ? "full_day" : leave?.duration === "half_day" ? "half_day" : null,
              leavePart: leave?.half_day_part ?? null,
            };
          })} /> : <div className="empty-state">No active team members were found.</div>}
          <p className="data-note role-note">Elapsed time includes scheduled breaks. Use the approved payroll run for pay calculations; this live view is operational guidance.</p>
        </section>}
        {message && <div className={success ? "success-banner" : "auth-error"} role="status">{message}</div>}
        <section className="team-detail-grid"><article className="card new-lead-card"><div className="leads-heading"><div><h2>Today</h2><p>{organizationHoliday ? `${organizationHoliday.title} · organization holiday` : "One check-in and one check-out per organization workday."}</p></div></div><div className="employee-kpi-list"><div className="employee-kpi-row"><span>Checked in</span><b>{dateTime(mine?.checked_in_at ?? null, timezone)}</b></div><div className="employee-kpi-row"><span>Checked out</span><b>{dateTime(mine?.checked_out_at ?? null, timezone)}</b></div><LiveHours checkedInAt={mine?.checked_in_at ?? null} checkedOutAt={mine?.checked_out_at ?? null}/>{mine?.scheduled_start_at && <div className="employee-kpi-row"><span>Arrival vs shift</span><b>{mine.late_minutes && mine.late_minutes > 0 ? `${mine.late_minutes} min late beyond grace` : "On time / within grace"}</b></div>}<div className="employee-kpi-row"><span>Today’s shift</span><b>{organizationHoliday ? `Holiday · ${organizationHoliday.title}` : myShift ? myShift.is_working_day ? `${myShift.starts_at?.slice(0, 5)}–${myShift.ends_at?.slice(0, 5)}` : "Day off" : "No shift assigned"}</b></div>{!organizationHoliday && myShift?.is_working_day && <div className="employee-kpi-row"><span>Scheduled break</span><b>{myShift.break_minutes} min</b></div>}</div><div className="stage-form">{!mine ? <form action={recordAttendance}><input type="hidden" name="organization_id" value={orgId}/><input type="hidden" name="action_name" value="check_in"/><button className="primary-button" type="submit">Check in</button></form> : !mine.checked_out_at ? <form action={recordAttendance}><input type="hidden" name="organization_id" value={orgId}/><input type="hidden" name="action_name" value="check_out"/><button className="primary-button" type="submit">Check out</button></form> : <span className="live-metric-detail">Day complete</span>}</div><p className="form-help">Elapsed hours count from check-in and do not deduct scheduled breaks. Use approved attendance for payroll review.</p></article>
          <article className="card leads-card"><div className="leads-heading"><div><h2>{canManage ? "Team attendance" : "My recent attendance"}</h2><p>{canManage ? "Visible to HR, owners and admins, or teammates explicitly granted attendance access. Elapsed time includes any scheduled break." : "Only your personal attendance records are shown."}</p></div></div>{records?.length ? <div className="table-scroll"><table className="lead-table"><thead><tr>{canManage && <th>Employee</th>}<th>Work date</th><th>Check in</th><th>Check out</th><th>Elapsed</th><th>Arrival</th></tr></thead><LiveHoursTable showEmployee={Boolean(canManage)} rows={(records ?? []).map((row) => ({ id: row.id, employee: names.get(row.member_id) ?? "Team member", workDate: dateLabel(row.work_date), checkIn: dateTime(row.checked_in_at, timezone), checkOut: dateTime(row.checked_out_at, timezone), checked_in_at: row.checked_in_at, checked_out_at: row.checked_out_at, scheduled_start_at: row.scheduled_start_at, late_grace_minutes_at_checkin: row.late_grace_minutes_at_checkin, late_minutes: row.late_minutes }))}/></table></div> : <div className="empty-state">No attendance has been recorded yet.</div>}</article>
        </section>
        <section className="card leads-card"><div className="leads-heading"><div><h2>My weekly shift</h2><p>Your current effective schedule by organization workday. Hours are shown in {timezone}.</p></div></div>{["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"].some((_, weekday) => scheduleByMemberWeekday.has(`${user.id}:${weekday}`)) ? <div className="table-scroll"><table className="lead-table"><thead><tr><th>Day</th><th>Shift</th><th>Break</th><th>Effective from</th></tr></thead><tbody>{["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"].map((day, weekday) => { const shift = scheduleByMemberWeekday.get(`${user.id}:${weekday}`); return shift ? <tr key={day}><td>{day}</td><td>{shift.is_working_day ? `${shift.starts_at?.slice(0, 5)}–${shift.ends_at?.slice(0, 5)}` : "Day off"}</td><td>{shift.is_working_day ? `${shift.break_minutes} min` : "—"}</td><td>{dateLabel(shift.effective_from)}</td></tr> : null; })}</tbody></table></div> : <div className="empty-state">HR has not assigned a shift schedule yet.</div>}</section>
        {canManage && <section className="team-detail-grid"><WeeklyShiftEditor organizationId={orgId} effectiveFrom={orgToday} members={(activeMembers ?? []).map((member) => ({ user_id: member.user_id, department: member.department, name: names.get(member.user_id) ?? "Team member" }))} shifts={currentShifts.map((shift) => ({ member_id: shift.member_id, weekday: shift.weekday, is_working_day: shift.is_working_day, starts_at: shift.starts_at, ends_at: shift.ends_at, break_minutes: shift.break_minutes }))}/><article className="card leads-card"><div className="leads-heading"><div><h2>Team shifts</h2><p>Current schedules visible to HR-authorized roles.</p></div></div>{currentShifts.length ? <div className="table-scroll"><table className="lead-table"><thead><tr><th>Employee</th><th>Day</th><th>Shift</th><th>Break</th><th>Effective</th></tr></thead><tbody>{currentShifts.map((shift) => <tr key={shift.id}><td>{names.get(shift.member_id) ?? "Team member"}</td><td>{["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][shift.weekday]}</td><td>{shift.is_working_day ? `${shift.starts_at?.slice(0, 5)}–${shift.ends_at?.slice(0, 5)}` : "Day off"}</td><td>{shift.is_working_day ? `${shift.break_minutes} min` : "—"}</td><td>{dateLabel(shift.effective_from)}</td></tr>)}</tbody></table></div> : <div className="empty-state">No employee shifts are scheduled.</div>}</article><AttendancePolicyCard organizationId={orgId} lateGraceMinutes={lateGraceMinutes}/></section>}
        <section className="card new-lead-card"><div className="leads-heading"><div><h2>Request a time correction</h2><p>Choose one of your recorded days from the last 90 days. HR reviews every request; a pending request prevents duplicates for that day.</p></div></div>{correctionCandidates.length ? <form action={requestAttendanceCorrection} className="lead-form"><input type="hidden" name="organization_id" value={orgId}/><label>Workday<select name="attendance_id" required defaultValue=""><option value="" disabled>Select a recorded workday</option>{correctionCandidates.map((row) => <option value={row.id} key={row.id}>{dateLabel(row.work_date)} · {dateTime(row.checked_in_at, timezone)}–{dateTime(row.checked_out_at, timezone)}</option>)}</select></label><label>Correct check-in · {timezone}<input type="datetime-local" name="proposed_check_in" required/></label><label>Correct check-out · {timezone}<input type="datetime-local" name="proposed_check_out"/></label><label>Why does this time need correction?<textarea name="reason" rows={3} maxLength={1000} minLength={3} required placeholder="Add a short explanation for HR"/></label><button className="primary-button" type="submit">Send correction request</button></form> : <div className="empty-state">No recorded workday is available for a correction request. A day can have one pending request at a time.</div>}</section>
        <section className="card leads-card"><div className="leads-heading"><div><h2>{canManage ? "Attendance correction review" : "My correction requests"}</h2><p>{canManage ? "Approving applies the requested times and writes an attendance audit event." : "Your requests and decisions are visible here."}</p></div></div>{corrections?.length ? <div className="table-scroll"><table className="lead-table"><thead><tr>{canManage && <th>Employee</th>}<th>Work date</th><th>Recorded</th><th>Requested</th><th>Reason</th><th>Status</th>{canManage && <th>Review</th>}</tr></thead><tbody>{corrections.map((row) => { const day = currentByAttendance.get(row.attendance_id); return <tr key={row.id}>{canManage && <td>{names.get(row.member_id) ?? "Team member"}</td>}<td>{day ? dateLabel(day.work_date) : "—"}</td><td>{day ? `${dateTime(day.checked_in_at, timezone)} – ${dateTime(day.checked_out_at, timezone)}` : "—"}</td><td>{dateTime(row.proposed_check_in, timezone)} – {dateTime(row.proposed_check_out, timezone)}</td><td>{row.reason}</td><td><span className={`stage-pill stage-${row.status === "approved" ? "completed" : row.status === "pending" ? "review" : "urgent"}`}>{row.status}</span></td>{canManage && <td>{row.status === "pending" ? <form action={reviewAttendanceCorrection} className="stage-form"><input type="hidden" name="organization_id" value={orgId}/><input type="hidden" name="correction_id" value={row.id}/><button name="decision" value="approved" type="submit">Approve</button><button name="decision" value="rejected" type="submit">Decline</button></form> : "—"}</td>}</tr>; })}</tbody></table></div> : <div className="empty-state">No correction requests yet.</div>}</section>
        <footer className="footer"><span>© 2026 Let’s Go Central</span><span>Attendance corrections require HR review and are audited</span></footer>
      </div>
    </section>
  </main>;
}
