export function formatTaskDueAt(value, timezone) {
  if (!value) return "No due date set";
  const instant = new Date(value);
  if (!Number.isFinite(instant.getTime())) return "Due time unavailable";
  const options = { year: "numeric", month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZoneName: "short" };
  try {
    return new Intl.DateTimeFormat("en-IN", { ...options, timeZone: timezone || "UTC" }).format(instant);
  } catch {
    return `${new Intl.DateTimeFormat("en-IN", { ...options, timeZone: "UTC" }).format(instant)} (UTC)`;
  }
}
