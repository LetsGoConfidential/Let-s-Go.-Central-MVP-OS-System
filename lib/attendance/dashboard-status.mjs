export function dashboardAttendanceStatus({ checkedInAt, checkedOutAt, onLeave, holiday, shift }) {
  if (checkedInAt && checkedOutAt) return "Completed";
  if (checkedInAt) return "Checked in";
  if (onLeave) return "On leave";
  if (holiday) return "Holiday";
  if (!shift) return "No shift assigned";
  return shift.isWorkingDay ? "Awaiting check-in" : "Day off";
}
