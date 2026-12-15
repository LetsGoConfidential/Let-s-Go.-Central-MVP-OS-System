function dateParts(instant, timezone) {
  const formatter = new Intl.DateTimeFormat("en-US", {
    timeZone: timezone, calendar: "gregory", numberingSystem: "latn", hourCycle: "h23",
    year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit",
  });
  return Object.fromEntries(formatter.formatToParts(instant).map(({ type, value }) => [type, value]));
}

export function taskDateInZone(value, timezone) {
  if (!value) return "";
  const instant = new Date(value);
  if (!Number.isFinite(instant.getTime())) return "";
  try {
    const parts = dateParts(instant, timezone || "UTC");
    return `${parts.year.padStart(4, "0")}-${parts.month}-${parts.day}`;
  } catch {
    return "";
  }
}

export function taskDeadlineForDate(date, timezone) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
  const target = Date.parse(`${date}T23:59:00Z`);
  if (!Number.isFinite(target) || new Date(target).toISOString().slice(0, 10) !== date) return null;
  let candidate = target;
  try {
    // Resolve the local wall time using the offset at the candidate instant.
    // Verify the result rather than accepting a skipped local time at a DST transition.
    for (let attempt = 0; attempt < 5; attempt++) {
      const p = dateParts(new Date(candidate), timezone || "UTC");
      const represented = Date.parse(`${p.year.padStart(4, "0")}-${p.month}-${p.day}T${p.hour}:${p.minute}:${p.second}Z`);
      if (!Number.isFinite(represented)) return null;
      if (represented === target) return new Date(candidate).toISOString();
      candidate += target - represented;
    }
  } catch {
    return null;
  }
  return null;
}

export function taskDateLabel(value, timezone, includeYear = true) {
  if (!value) return "No due date";
  const instant = new Date(value);
  if (!Number.isFinite(instant.getTime())) return "Date unavailable";
  const options = { day: "numeric", month: "short", ...(includeYear ? { year: "numeric" } : {}) };
  try {
    return new Intl.DateTimeFormat("en-IN", { ...options, timeZone: timezone || "UTC" }).format(instant);
  } catch {
    return new Intl.DateTimeFormat("en-IN", { ...options, timeZone: "UTC" }).format(instant);
  }
}
