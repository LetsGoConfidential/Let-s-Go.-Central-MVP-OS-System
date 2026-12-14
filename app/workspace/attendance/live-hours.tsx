"use client";

import { useEffect, useState } from "react";
import { elapsedSeconds, formatElapsedSeconds, totalElapsedSeconds } from "@/lib/attendance/time.mjs";

export function LiveHours({ checkedInAt, checkedOutAt }: { checkedInAt: string | null; checkedOutAt: string | null }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!checkedInAt || checkedOutAt) return;
    const timer = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(timer);
  }, [checkedInAt, checkedOutAt]);

  if (!checkedInAt) return <div className="employee-kpi-row"><span>Hours today</span><b>Not checked in</b></div>;
  const duration = elapsedSeconds({ checkedInAt, checkedOutAt }, now) ?? 0;
  return <div className="employee-kpi-row"><span>Hours today{!checkedOutAt && <span className="live-label"> · live</span>}</span><b>{formatElapsedSeconds(duration)}</b></div>;
}

export function LiveHoursTotal({ rows, unavailable = false }: { rows: { checkedInAt: string | null; checkedOutAt: string | null }[]; unavailable?: boolean }) {
  const [now, setNow] = useState(() => Date.now());
  const hasActiveClock = rows.some((row) => row.checkedInAt && !row.checkedOutAt);
  useEffect(() => {
    if (!hasActiveClock) return;
    const timer = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(timer);
  }, [hasActiveClock]);

  const totalSeconds = totalElapsedSeconds(rows, now);

  return <b className="people-pulse-live-total">{unavailable ? "—" : formatElapsedSeconds(totalSeconds)}{!unavailable && hasActiveClock && <span className="live-label">Live</span>}</b>;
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
      const duration = elapsedSeconds({ checkedInAt: row.checked_in_at, checkedOutAt: row.checked_out_at }, now);
      return <tr key={row.id}>
        {showEmployee && <td>{row.employee}</td>}
        <td>{row.workDate}</td><td>{row.checkIn}</td><td>{row.checkOut}</td>
        <td>{duration === null ? "—" : formatElapsedSeconds(duration)}{row.checked_in_at && !row.checked_out_at && <span className="live-label"> · live</span>}</td>
        <td>{row.scheduled_start_at === null ? "—" : row.late_minutes && row.late_minutes > 0 ? `${row.late_minutes} min late` : "On time / within grace"}</td>
      </tr>;
    })}
  </tbody>;
}
