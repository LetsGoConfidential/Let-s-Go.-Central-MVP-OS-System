export type PayrollAmounts = {
  currency: string;
  base_salary: number;
  monthly_allowance: number;
  bonus_paid: number;
  other_additions: number;
  deductions: number;
  net_pay: number;
};
export function summarizePayroll(entries: PayrollAmounts[]): (PayrollAmounts & { count: number })[];
export function formatPayrollAmount(amount: number, currency: string): string;
