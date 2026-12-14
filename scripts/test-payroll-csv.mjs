import assert from "node:assert/strict";
import test from "node:test";
import { buildPayrollCsv } from "../lib/payroll-csv.mjs";

const run = { period_start: "2026-11-01", period_end: "2026-11-30", status: "approved" };
const entry = {
  member_id: "employee-1", currency: "INR", base_salary: 50000, monthly_allowance: 0,
  bonus_paid: 0, other_additions: 0, deductions: 0, net_pay: 50000,
};

test("attendance fields are included only when the caller is authorized to review attendance", () => {
  const attendance = new Map([["employee-1", { days_present: 20, elapsed_seconds: 360_000 }]]);
  const authorizedCsv = buildPayrollCsv({
    run, entries: [entry], names: new Map([["employee-1", "Employee One"]]),
    attendanceByMember: attendance, includeAttendance: true,
  });
  assert.match(authorizedCsv, /"Attendance days present","Elapsed attendance hours"/);
  assert.match(authorizedCsv, /"Employee One","INR","20","100"/);

  const payrollOnlyCsv = buildPayrollCsv({
    run, entries: [entry], names: new Map([["employee-1", "Employee One"]]),
    attendanceByMember: new Map([["employee-1", { days_present: 777, elapsed_seconds: 987_654_321 }]]),
    includeAttendance: false,
  });
  assert.doesNotMatch(payrollOnlyCsv, /Attendance days present|Elapsed attendance hours|"777"|"274348\.42"/);
  assert.match(payrollOnlyCsv, /"Employee One","INR","50000"/);
});

test("payroll CSV escapes spreadsheet formulas and preserves quoted names", () => {
  const csv = buildPayrollCsv({
    run, entries: [entry], names: new Map([["employee-1", '=2+2, "test"']]),
    attendanceByMember: new Map(), includeAttendance: false,
  });
  assert.match(csv, /"'=2\+2, ""test"""/);
  assert.ok(csv.startsWith("\uFEFF"));
});
