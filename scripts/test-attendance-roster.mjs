import assert from "node:assert/strict";
import test from "node:test";
import { attendanceRosterStatus } from "../lib/attendance/roster-status.mjs";

const base = { active: false, checkedOutAt: null, checkedInAt: null, isHoliday: false, isScheduled: false, schedule: "Unscheduled" };

test("organization holidays do not appear as missed check-ins", () => {
  assert.equal(attendanceRosterStatus({ ...base, isHoliday: true, schedule: "Holiday · Diwali" }), "Organization holiday");
});

test("recorded attendance remains visible on a holiday", () => {
  assert.equal(attendanceRosterStatus({ ...base, isHoliday: true, checkedInAt: "2026-12-14T04:00:00Z" }), "Check-in recorded");
  assert.equal(attendanceRosterStatus({ ...base, isHoliday: true, checkedInAt: "2026-12-14T04:00:00Z", checkedOutAt: "2026-12-14T12:00:00Z" }), "Shift complete");
});

test("ordinary schedules retain their expected status", () => {
  assert.equal(attendanceRosterStatus({ ...base, isScheduled: true }), "Awaiting check-in");
  assert.equal(attendanceRosterStatus({ ...base, schedule: "Day off" }), "Day off");
});

test("approved full-day leave replaces an expected check-in", () => {
  assert.equal(attendanceRosterStatus({ ...base, isScheduled: true, approvedLeave: "full_day" }), "On approved leave");
});

test("recorded work and holidays remain visible during approved leave", () => {
  assert.equal(attendanceRosterStatus({ ...base, active: true, approvedLeave: "full_day" }), "Working now");
  assert.equal(attendanceRosterStatus({ ...base, checkedOutAt: "2026-12-14T12:00:00Z", approvedLeave: "full_day" }), "Shift complete");
  assert.equal(attendanceRosterStatus({ ...base, isHoliday: true, approvedLeave: "full_day" }), "Organization holiday");
});

test("half-day leave does not suppress the scheduled check-in", () => {
  assert.equal(attendanceRosterStatus({ ...base, isScheduled: true, approvedLeave: "half_day" }), "Awaiting check-in");
});
