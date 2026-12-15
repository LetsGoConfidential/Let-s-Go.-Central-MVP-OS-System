import assert from "node:assert/strict";
import test from "node:test";
import { formatTaskDueAt } from "../lib/notifications/task-assignment-email.mjs";

test("task due times use the organization timezone", () => {
  const instant = "2026-12-14T04:00:00.000Z";
  const india = formatTaskDueAt(instant, "Asia/Kolkata");
  const newYork = formatTaskDueAt(instant, "America/New_York");
  assert.notEqual(india, newYork);
  assert.match(india, /GMT\+5:30|IST/);
});

test("task due time falls back to clearly labeled UTC for an invalid timezone", () => {
  const result = formatTaskDueAt("2026-12-14T04:00:00.000Z", "Not/A-Timezone");
  assert.match(result, /UTC\)$/);
});

test("task email handles missing and invalid due dates", () => {
  assert.equal(formatTaskDueAt(null, "Asia/Kolkata"), "No due date set");
  assert.equal(formatTaskDueAt("not-a-date", "Asia/Kolkata"), "Due time unavailable");
});
