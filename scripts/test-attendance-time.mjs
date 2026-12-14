import assert from "node:assert/strict";
import test from "node:test";
import { elapsedSeconds, formatElapsedSeconds, totalElapsedSeconds } from "../lib/attendance/time.mjs";

const start = "2026-12-14T04:00:00.000Z";
const middle = "2026-12-14T05:30:00.000Z";
const now = new Date("2026-12-14T06:30:00.000Z").getTime();

test("elapsed hours use the check-out time or the live clock", () => {
  assert.equal(elapsedSeconds({ checkedInAt: start, checkedOutAt: middle }, now), 5400);
  assert.equal(elapsedSeconds({ checkedInAt: start, checkedOutAt: null }, now), 9000);
  assert.equal(elapsedSeconds({ checkedInAt: null, checkedOutAt: null }, now), null);
});

test("team total sums recorded and open intervals and clamps future timestamps", () => {
  assert.equal(totalElapsedSeconds([
    { checkedInAt: start, checkedOutAt: middle },
    { checkedInAt: middle, checkedOutAt: null },
    { checkedInAt: "2026-12-14T07:00:00.000Z", checkedOutAt: null },
  ], now), 9000);
});

test("elapsed display rounds down to complete minutes", () => {
  assert.equal(formatElapsedSeconds(9000), "2h 30m");
  assert.equal(formatElapsedSeconds(-10), "0h 00m");
});
