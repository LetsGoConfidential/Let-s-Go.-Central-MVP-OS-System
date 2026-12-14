"use client";

import { useEffect, useState } from "react";

export type AttendanceRosterRow = {
  id: string;
  employee: string;
  department: string;
  schedule: string;
  isScheduled: boolean;
  checkedInAt: string | null;
  checkedOutAt: string | null;
  lateMinutes: number;
};

function duration(start: string, end: number | string) {
  const seconds = Math.max(0, Math.floor((new Date(end).getTime() - new Date(start).getTime()) / 1000));
  return `${Math.floor(seconds / 3600)}h ${String(Math.floor((seconds % 3600) / 60)).padStart(2, "0")}m`;
}

function time(value: string | null, timezone: string) {
  return value ? new Intl.DateTimeFormat("en-IN", { hour: "2-digit", minute: "2-digit", timeZone: timezone }).format(new Date(value)) : "—";
}

export function AttendanceRosterTable({ rows, timezone }: { rows: AttendanceRosterRow[]; timezone: string }) {
  const [now, setNow] = useState(() => Date.now());
  const hasActiveShift = rows.some((row) => row.checkedInAt && !row.checkedOutAt);
  useEffect(() => {
    if (!hasActiveShift) return;
    const timer = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(timer);
  }, [hasActiveShift]);

  return <div className="table-scroll attendance-roster-scroll"><table className="lead-table attendance-roster-table">
    <thead><tr><th>Employee</th><th>Department</th><th>Today’s shift</th><th>Check in</th><th>Check out</th><th>Hours today</th><th>Attendance</th></tr></thead>
    <tbody>{rows.map((row) => {
      const active = Boolean(row.checkedInAt && !row.checkedOutAt);
      const hours = row.checkedInAt ? duration(row.checkedInAt, row.checkedOutAt ?? now) : "—";
      const status = active ? "Working now" : row.checkedOutAt ? "Shift complete" : row.checkedInAt ? "Check-in recorded" : row.isScheduled ? "Awaiting check-in" : row.schedule === "Day off" ? "Day off" : "Unscheduled";
      const statusClass = active ? "active" : row.checkedOutAt ? "complete" : row.isScheduled && !row.checkedInAt ? "waiting" : "neutral";
      return <tr key={row.id}>
        <td><b>{row.employee}</b></td><td>{row.department}</td><td>{row.schedule}</td>
        <td>{time(row.checkedInAt, timezone)}{row.lateMinutes > 0 && <small className="attendance-late-note">{row.lateMinutes} min late</small>}</td>
        <td>{time(row.checkedOutAt, timezone)}</td>
        <td>{hours}{active && <small className="attendance-live-note">Live · includes break</small>}</td>
        <td><span className={`attendance-status attendance-status-${statusClass}`}><i aria-hidden="true"/>{status}</span></td>
      </tr>;
    })}</tbody>
  </table></div>;
}
