"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { elapsedSeconds, formatElapsedSeconds } from "@/lib/attendance/time.mjs";
import { attendanceRosterStatus } from "@/lib/attendance/roster-status.mjs";

export type AttendanceRosterRow = {
  id: string;
  employee: string;
  department: string;
  schedule: string;
  isScheduled: boolean;
  isHoliday: boolean;
  checkedInAt: string | null;
  checkedOutAt: string | null;
  lateMinutes: number;
  approvedLeave: "full_day" | "half_day" | null;
  leavePart: string | null;
};

function time(value: string | null, timezone: string) {
  return value ? new Intl.DateTimeFormat("en-IN", { hour: "2-digit", minute: "2-digit", timeZone: timezone }).format(new Date(value)) : "—";
}

export function AttendanceRosterTable({ rows, timezone }: { rows: AttendanceRosterRow[]; timezone: string }) {
  const router = useRouter();
  const [refreshing, startRefresh] = useTransition();
  const [now, setNow] = useState(() => Date.now());
  const [search, setSearch] = useState("");
  const [department, setDepartment] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const departments = [...new Set(rows.map((row) => row.department))].sort();
  const statusOf = (row: AttendanceRosterRow) => attendanceRosterStatus({
    active: Boolean(row.checkedInAt && !row.checkedOutAt),
    checkedOutAt: row.checkedOutAt, checkedInAt: row.checkedInAt,
    isHoliday: row.isHoliday, isScheduled: row.isScheduled, schedule: row.schedule,
    approvedLeave: row.approvedLeave,
  });
  const statuses = [...new Set(rows.map(statusOf))].sort();
  const statusCounts = statuses.map((status) => ({ status, count: rows.filter((row) => statusOf(row) === status).length }));
  const filtered = rows.filter((row) =>
    (!search || row.employee.toLowerCase().includes(search.trim().toLowerCase())) &&
    (!department || row.department === department) && (!statusFilter || statusOf(row) === statusFilter)
  );
  const hasActiveShift = rows.some((row) => row.checkedInAt && !row.checkedOutAt);
  useEffect(() => {
    if (!hasActiveShift) return;
    const timer = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(timer);
  }, [hasActiveShift]);

  return <div>
    <div className="roster-summary" aria-label="Filter roster by status">
      {statusCounts.map(({ status, count }) => <button type="button" key={status}
        aria-pressed={statusFilter === status}
        onClick={() => setStatusFilter(statusFilter === status ? "" : status)}>
        <b>{count}</b> {status}
      </button>)}
      <button type="button" disabled={refreshing} onClick={() => startRefresh(() => router.refresh())}>
        {refreshing ? "Refreshing…" : "Refresh roster"}
      </button>
    </div>
    <div className="roster-filters">
      <label>Search employee<input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Employee name"/></label>
      <label>Department<select value={department} onChange={(event) => setDepartment(event.target.value)}><option value="">All departments</option>{departments.map((item) => <option key={item}>{item}</option>)}</select></label>
      <label>Attendance status<select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)}><option value="">All statuses</option>{statuses.map((item) => <option key={item}>{item}</option>)}</select></label>
      {(search || department || statusFilter) && <button type="button" onClick={() => { setSearch(""); setDepartment(""); setStatusFilter(""); }}>Clear filters</button>}
    </div>
    <p className="data-note" aria-live="polite">Showing {filtered.length} of {rows.length} team members</p>
    {!filtered.length && <div className="empty-state">No employees match these filters.</div>}
    <div className="table-scroll attendance-roster-scroll"><table className="lead-table attendance-roster-table">
    <thead><tr><th>Employee</th><th>Department</th><th>Today’s shift</th><th>Check in</th><th>Check out</th><th>Hours today</th><th>Attendance</th></tr></thead>
    <tbody>{filtered.map((row) => {
      const active = Boolean(row.checkedInAt && !row.checkedOutAt);
      const hours = row.checkedInAt ? formatElapsedSeconds(elapsedSeconds({ checkedInAt: row.checkedInAt, checkedOutAt: row.checkedOutAt }, now) ?? 0) : "—";
      const status = statusOf(row);
      const statusClass = active ? "active" : row.checkedOutAt ? "complete" : row.isScheduled && !row.checkedInAt ? "waiting" : "neutral";
      return <tr key={row.id}>
        <td><b>{row.employee}</b></td><td>{row.department}</td><td>{row.schedule}</td>
        <td>{time(row.checkedInAt, timezone)}{row.lateMinutes > 0 && <small className="attendance-late-note">{row.lateMinutes} min late</small>}</td>
        <td>{time(row.checkedOutAt, timezone)}</td>
        <td>{hours}{active && <small className="attendance-live-note">Live · includes break</small>}</td>
        <td><span className={`attendance-status attendance-status-${statusClass}`}><i aria-hidden="true"/>{status}</span>{row.approvedLeave === "half_day" && <small>Approved half-day leave{row.leavePart ? ` · ${row.leavePart}` : ""}</small>}</td>
      </tr>;
    })}</tbody>
  </table></div></div>;
}
