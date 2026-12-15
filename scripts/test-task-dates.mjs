import assert from "node:assert/strict";
import test from "node:test";
import { taskDateInZone, taskDateLabel, taskDeadlineForDate } from "../lib/tasks/dates.mjs";

test("calendar deadlines are the end of the selected day in each workspace", () => {
  assert.equal(taskDeadlineForDate("2026-12-14", "Asia/Kolkata"), "2026-12-14T18:29:00.000Z");
  assert.equal(taskDeadlineForDate("2026-12-14", "America/New_York"), "2026-12-15T04:59:00.000Z");
  assert.equal(taskDateInZone("2026-12-15T04:59:00.000Z", "America/New_York"), "2026-12-14");
  assert.match(taskDateLabel("2026-12-15T04:59:00.000Z", "America/New_York"), /14 Dec 2026/);
});

test("daylight-saving offsets are resolved for the selected day", () => {
  assert.equal(taskDeadlineForDate("2026-03-08", "America/New_York"), "2026-03-09T03:59:00.000Z");
  assert.equal(taskDeadlineForDate("2026-11-01", "America/New_York"), "2026-11-02T04:59:00.000Z");
});

test("invalid dates and timezones are rejected", () => {
  assert.equal(taskDeadlineForDate("2026-02-30", "UTC"), null);
  assert.equal(taskDeadlineForDate("2026-12-14", "Not/A-Timezone"), null);
  assert.equal(taskDeadlineForDate("2011-12-30", "Pacific/Apia"), null);
  assert.equal(taskDateInZone("invalid", "UTC"), "");
});
