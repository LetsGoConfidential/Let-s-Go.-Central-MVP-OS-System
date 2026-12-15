import assert from "node:assert/strict";
import test from "node:test";
import { dashboardAttendanceStatus } from "../lib/attendance/dashboard-status.mjs";

const base = { checkedInAt: null, checkedOutAt: null, onLeave: false, holiday: false, shift: null };

test("recorded work takes precedence over leave and holidays", () => {
  assert.equal(dashboardAttendanceStatus({ ...base, checkedInAt: "2026-12-15T04:00:00Z", onLeave: true }), "Checked in");
  assert.equal(dashboardAttendanceStatus({ ...base, checkedInAt: "2026-12-15T04:00:00Z", checkedOutAt: "2026-12-15T12:00:00Z", holiday: true }), "Completed");
});

test("approved leave, holidays and shifts have distinct statuses", () => {
  assert.equal(dashboardAttendanceStatus({ ...base, onLeave: true, holiday: true }), "On leave");
  assert.equal(dashboardAttendanceStatus({ ...base, holiday: true, shift: { isWorkingDay: true } }), "Holiday");
  assert.equal(dashboardAttendanceStatus({ ...base, shift: { isWorkingDay: true } }), "Awaiting check-in");
  assert.equal(dashboardAttendanceStatus({ ...base, shift: { isWorkingDay: false } }), "Day off");
  assert.equal(dashboardAttendanceStatus(base), "No shift assigned");
});
