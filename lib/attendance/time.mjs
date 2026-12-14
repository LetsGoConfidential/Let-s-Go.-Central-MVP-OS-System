export function elapsedSeconds(interval, now = Date.now()) {
  if (!interval.checkedInAt) return null;
  const end = interval.checkedOutAt ? new Date(interval.checkedOutAt).getTime() : now;
  return Math.max(0, (end - new Date(interval.checkedInAt).getTime()) / 1000);
}

export function totalElapsedSeconds(intervals, now = Date.now()) {
  return intervals.reduce((total, interval) => total + (elapsedSeconds(interval, now) ?? 0), 0);
}

export function formatElapsedSeconds(seconds) {
  const total = Math.max(0, Math.floor(seconds));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  return `${hours}h ${String(minutes).padStart(2, "0")}m`;
}
