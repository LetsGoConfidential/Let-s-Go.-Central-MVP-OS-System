import { ArrowRight } from "lucide-react";
import { formatPayrollAmount, summarizePayroll, type PayrollAmounts } from "@/lib/payroll/run-summary.mjs";
import "./attendance-roster.css";

export function PayrollRunSummary({ entries, status, href, unavailable = false }: { entries: PayrollAmounts[]; status: string; href: string; unavailable?: boolean }) {
  const groups = summarizePayroll(entries);
  return <section className="card people-team-roster" aria-labelledby="payroll-summary-heading">
    <div className="people-roster-heading"><div><span className="people-overline">PAYROLL REVIEW</span><h2 id="payroll-summary-heading">Latest payroll breakdown</h2><p>Run status · {status}</p></div><a className="signin-link" href={href}>Open payroll <ArrowRight size={14}/></a></div>
    {unavailable ? <p className="empty-state" role="status">Payroll totals could not be loaded. Try again from Payroll.</p> : !groups.length ? <p className="empty-state">No employee entries in this run.</p> : groups.map((group) => <div key={group.currency}>
      <p className="people-roster-footer">{group.currency} · {group.count} employee {group.count === 1 ? "entry" : "entries"}</p>
      <div className="people-roster-scroll"><table><thead><tr><th>Base pay</th><th>Allowances</th><th>Bonuses</th><th>Other additions</th><th>Deductions</th><th>Net pay</th></tr></thead>
        <tbody><tr>{[group.base_salary, group.monthly_allowance, group.bonus_paid, group.other_additions, group.deductions, group.net_pay].map((amount, index) => <td key={index}>{formatPayrollAmount(amount, group.currency)}</td>)}</tr></tbody>
      </table></div>
    </div>)}
    <p className="people-roster-footer">Amounts are grouped by currency. Payment status is recorded in Payroll.</p>
  </section>;
}
