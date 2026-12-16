export function attendanceRosterStatus({ active, checkedOutAt, checkedInAt, isHoliday, isScheduled, schedule, approvedLeave }) {
  if (active) return "Working now";
  if (checkedOutAt) return "Shift complete";
  if (checkedInAt) return "Check-in recorded";
  if (isHoliday) return "Organization holiday";
  if (approvedLeave === "full_day") return "On approved leave";
  if (isScheduled) return "Awaiting check-in";
  if (schedule === "Day off") return "Day off";
  return "Unscheduled";
}
