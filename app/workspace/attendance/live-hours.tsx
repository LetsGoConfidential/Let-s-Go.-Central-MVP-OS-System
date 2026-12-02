"use client";

import { useEffect, useState } from "react";

function formatDuration(seconds: number) {
  const total = Math.max(0, Math.floor(seconds));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  return `${hours}h ${String(minutes).padStart(2, "0")}m`;
}

export function LiveHours({ checkedInAt, checkedOutAt }: { checkedInAt: string | null; checkedOutAt: string | null }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!checkedInAt || checkedOutAt) return;
    const timer = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(timer);
  }, [checkedInAt, checkedOutAt]);

  if (!checkedInAt) return <div className="employee-kpi-row"><span>Hours today</span><b>Not checked in</b></div>;
  const end = checkedOutAt ? new Date(checkedOutAt).getTime() : now;
  const duration = (end - new Date(checkedInAt).getTime()) / 1000;
  return <div className="employee-kpi-row"><span>Hours today{!checkedOutAt && <span className="live-label"> · live</span>}</span><b>{formatDuration(duration)}</b></div>;
}

type AttendanceDurationRow = {
  id: string;
  employee: string;
  workDate: string;
  checkIn: string;
  checkOut: string;
  checked_in_at: string | null;
  checked_out_at: string | null;
  scheduled_start_at: string | null;
  late_grace_minutes_at_checkin: number | null;
  late_minutes: number | null;
};

export function LiveHoursTable({ rows, showEmployee }: { rows: AttendanceDurationRow[]; showEmployee: boolean }) {
  const [now, setNow] = useState(() => Date.now());
  const hasActiveClock = rows.some((row) => row.checked_in_at && !row.checked_out_at);
  useEffect(() => {
    if (!hasActiveClock) return;
    const timer = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(timer);
  }, [hasActiveClock]);

  return <tbody>
    {rows.map((row) => {
      const end = row.checked_out_at ? new Date(row.checked_out_at).getTime() : now;
      const duration = row.checked_in_at ? (end - new Date(row.checked_in_at).getTime()) / 1000 : null;
      return <tr key={row.id}>
        {showEmployee && <td>{row.employee}</td>}
        <td>{row.workDate}</td><td>{row.checkIn}</td><td>{row.checkOut}</td>
        <td>{duration === null ? "—" : formatDuration(duration)}{row.checked_in_at && !row.checked_out_at && <span className="live-label"> · live</span>}</td>
        <td>{row.scheduled_start_at === null ? "—" : row.late_minutes && row.late_minutes > 0 ? `${row.late_minutes} min late` : "On time / within grace"}</td>
      </tr>;
    })}
  </tbody>;
}
