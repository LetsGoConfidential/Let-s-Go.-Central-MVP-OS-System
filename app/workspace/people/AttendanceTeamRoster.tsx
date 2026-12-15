"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { RefreshCw, Search } from "lucide-react";
import type { DashboardAttendanceStatus } from "@/lib/attendance/dashboard-status.mjs";
import { LiveHours } from "../attendance/live-hours";
import "./attendance-roster.css";

export type AttendanceTeamRow = {
  id: string;
  name: string;
  department: string;
  shift: string;
  status: DashboardAttendanceStatus;
  checkedInAt: string | null;
  checkedOutAt: string | null;
  lateMinutes: number | null;
};

export function AttendanceTeamRoster({ rows, timezone, unavailable }: { rows: AttendanceTeamRow[]; timezone: string; unavailable: boolean }) {
  const router = useRouter();
  const [department, setDepartment] = useState("");
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("");
  useEffect(() => {
    const refresh = () => { if (document.visibilityState === "visible") router.refresh(); };
    const timer = window.setInterval(refresh, 60_000);
    return () => window.clearInterval(timer);
  }, [router]);
  const departments = useMemo(() => [...new Set(rows.map((row) => row.department))].sort(), [rows]);
  const statuses = useMemo(() => [...new Set(rows.map((row) => row.status))].sort(), [rows]);
  const filtered = rows.filter((row) => (!department || row.department === department)
    && (!status || row.status === status)
    && `${row.name} ${row.department}`.toLowerCase().includes(search.trim().toLowerCase()));

  return <section className="card people-team-roster" aria-labelledby="team-roster-heading">
    <div className="people-roster-heading"><div><span className="people-overline">DAILY OPERATIONS</span><h2 id="team-roster-heading">Team attendance roster</h2><p>Shift coverage and recorded hours · {timezone}</p></div>
      <button type="button" className="people-roster-refresh" onClick={() => router.refresh()}><RefreshCw size={14}/> Refresh</button>
    </div>
    {unavailable ? <p role="status" className="empty-state">The team roster could not be loaded. Refresh to try again.</p> : <>
      <div className="people-roster-filters">
        <label className="people-roster-search"><Search size={15}/><span className="sr-only">Search employees or departments</span><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search employees"/></label>
        <label><span className="sr-only">Department</span><select value={department} onChange={(event) => setDepartment(event.target.value)}><option value="">All departments</option>{departments.map((item) => <option key={item}>{item}</option>)}</select></label>
        <label><span className="sr-only">Attendance status</span><select value={status} onChange={(event) => setStatus(event.target.value)}><option value="">All statuses</option>{statuses.map((item) => <option key={item}>{item}</option>)}</select></label>
      </div>
      <div className="people-roster-scroll"><table><thead><tr><th>Employee</th><th>Department</th><th>Today’s shift</th><th>Status</th><th>Elapsed hours</th></tr></thead><tbody>
        {filtered.map((row) => <tr key={row.id}><td><b>{row.name}</b></td><td>{row.department}</td><td>{row.shift}</td><td><span className={`people-roster-status ${row.status === "Checked in" ? "is-active" : row.status === "Completed" ? "is-complete" : ""}`}>{row.status}</span>{Boolean(row.lateMinutes) && <small className="people-roster-late">{row.lateMinutes} min late</small>}</td><td>{row.checkedInAt ? <LiveHours checkedInAt={row.checkedInAt} checkedOutAt={row.checkedOutAt}/> : "—"}</td></tr>)}
      </tbody></table></div>
      {!filtered.length && <p className="empty-state">{rows.length ? "No employees match these filters." : "No active team members found."}</p>}
      <p className="people-roster-footer">Showing {filtered.length} of {rows.length} employees. Refreshes every minute while this page is visible. Hours show elapsed time.</p>
    </>}
  </section>;
}
