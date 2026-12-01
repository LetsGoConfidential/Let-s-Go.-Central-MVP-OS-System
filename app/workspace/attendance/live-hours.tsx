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
