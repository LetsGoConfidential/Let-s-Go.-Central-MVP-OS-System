import assert from "node:assert/strict";
import test from "node:test";
import { formatPayrollAmount, summarizePayroll } from "../lib/payroll/run-summary.mjs";

const base = { currency: "INR", base_salary: 100.1, monthly_allowance: 10, bonus_paid: 5, other_additions: 2, deductions: 3, net_pay: 114.1 };
test("summaries keep currencies separate and add minor units", () => {
  const groups = summarizePayroll([base, base, { ...base, currency: "USD" }]);
  assert.equal(groups.length, 2);
  assert.equal(groups[0].count, 2);
  assert.equal(groups[0].base_salary, 200.2);
  assert.equal(groups[0].net_pay, 228.2);
  assert.equal(groups[1].currency, "USD");
});
test("empty runs and currency formatting are supported", () => {
  assert.deepEqual(summarizePayroll([]), []);
  assert.match(formatPayrollAmount(1234.5, "INR"), /1,234\.50/);
});
