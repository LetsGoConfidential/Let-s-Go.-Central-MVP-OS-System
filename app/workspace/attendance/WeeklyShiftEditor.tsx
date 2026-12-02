"use client";

import { useMemo, useState } from "react";
import { saveEmployeeWeeklyShiftSchedule } from "./actions";

type MemberOption = { user_id: string; department: string | null; name: string };
type Shift = {
  member_id: string;
  weekday: number;
  is_working_day: boolean;
  starts_at: string | null;
  ends_at: string | null;
  break_minutes: number;
};

const weekdays = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const defaults = weekdays.map((_, weekday) => ({
  weekday,
  working_day: weekday >= 1 && weekday <= 5,
  starts_at: "09:30",
  ends_at: "18:30",
  break_minutes: 60,
}));

export function WeeklyShiftEditor({
  organizationId,
  effectiveFrom,
  members,
  shifts,
}: {
  organizationId: string;
  effectiveFrom: string;
  members: MemberOption[];
  shifts: Shift[];
}) {
  const [memberId, setMemberId] = useState("");
  const byWeekday = useMemo(() => {
    const selected = shifts.filter((shift) => shift.member_id === memberId);
    const rows = defaults.map((day) => ({ ...day }));
    for (const shift of selected) {
      rows[shift.weekday] = {
        weekday: shift.weekday,
        working_day: shift.is_working_day,
        starts_at: shift.starts_at?.slice(0, 5) ?? "09:30",
        ends_at: shift.ends_at?.slice(0, 5) ?? "18:30",
        break_minutes: shift.break_minutes,
      };
    }
    return rows;
  }, [memberId, shifts]);
  const [roster, setRoster] = useState(byWeekday);

  function chooseMember(value: string) {
    setMemberId(value);
    const rows = defaults.map((day) => ({ ...day }));
    for (const shift of shifts.filter((item) => item.member_id === value)) {
      rows[shift.weekday] = {
        weekday: shift.weekday,
        working_day: shift.is_working_day,
        starts_at: shift.starts_at?.slice(0, 5) ?? "09:30",
        ends_at: shift.ends_at?.slice(0, 5) ?? "18:30",
        break_minutes: shift.break_minutes,
      };
    }
    setRoster(rows);
  }

  function updateDay(weekday: number, key: "working_day" | "starts_at" | "ends_at" | "break_minutes", value: string | boolean) {
    setRoster((current) => current.map((day) => day.weekday === weekday
      ? { ...day, [key]: key === "break_minutes" ? Number(value) : value }
      : day));
  }

  return <article className="card new-lead-card">
    <div className="leads-heading"><div><h2>Weekly shift roster</h2><p>Set all seven days in one save. Existing effective schedules load when you choose an employee.</p></div></div>
    <form action={saveEmployeeWeeklyShiftSchedule} className="weekly-shift-form">
      <input type="hidden" name="organization_id" value={organizationId}/>
      <input type="hidden" name="weekly_schedule" value={JSON.stringify(roster)}/>
      <label className="shift-employee">Employee<select name="member_id" required value={memberId} onChange={(event) => chooseMember(event.target.value)}><option value="" disabled>Select an employee</option>{members.map((member) => <option key={member.user_id} value={member.user_id}>{member.name}{member.department ? ` · ${member.department}` : ""}</option>)}</select></label>
      <label className="shift-effective">Effective from<input name="effective_from" type="date" defaultValue={effectiveFrom} required/></label>
      <div className="weekly-shift-days">{roster.map((day) => <section className={`weekly-shift-day${day.working_day ? "" : " is-off"}`} key={day.weekday}>
        <div className="weekly-shift-day-heading"><b>{weekdays[day.weekday]}</b><label className="shift-working-toggle"><input type="checkbox" checked={day.working_day} onChange={(event) => updateDay(day.weekday, "working_day", event.target.checked)}/> Working day</label></div>
        {day.working_day ? <div className="weekly-shift-times"><label>Starts<input type="time" value={day.starts_at} onChange={(event) => updateDay(day.weekday, "starts_at", event.target.value)} required/></label><label>Ends<input type="time" value={day.ends_at} onChange={(event) => updateDay(day.weekday, "ends_at", event.target.value)} required/></label><label>Break · min<input type="number" min="0" max="720" value={day.break_minutes} onChange={(event) => updateDay(day.weekday, "break_minutes", event.target.value)} required/></label></div> : <p className="shift-off-note">No scheduled work or break</p>}
      </section>)}</div>
      <div className="weekly-shift-footer"><span>Saving replaces the employee’s seven-day roster for this effective date.</span><button className="primary-button" type="submit" disabled={!memberId}>Save weekly roster</button></div>
    </form>
  </article>;
}
