export type DashboardAttendanceStatus = "Completed" | "Checked in" | "On leave" | "Holiday" | "No shift assigned" | "Awaiting check-in" | "Day off";
export function dashboardAttendanceStatus(input: {
  checkedInAt: string | null;
  checkedOutAt: string | null;
  onLeave: boolean;
  holiday: boolean;
  shift: { isWorkingDay: boolean } | null;
}): DashboardAttendanceStatus;
