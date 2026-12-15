const amounts = ["base_salary", "monthly_allowance", "bonus_paid", "other_additions", "deductions", "net_pay"];

export function summarizePayroll(entries) {
  const groups = new Map();
  for (const entry of entries) {
    const currency = entry.currency;
    const group = groups.get(currency) ?? { currency, count: 0, base_salary: 0, monthly_allowance: 0, bonus_paid: 0, other_additions: 0, deductions: 0, net_pay: 0 };
    group.count += 1;
    for (const amount of amounts) group[amount] += Math.round(Number(entry[amount]) * 100);
    groups.set(currency, group);
  }
  return [...groups.values()].sort((a, b) => a.currency.localeCompare(b.currency)).map((group) => {
    const result = { ...group };
    for (const amount of amounts) result[amount] /= 100;
    return result;
  });
}

export function formatPayrollAmount(amount, currency) {
  try { return new Intl.NumberFormat("en-IN", { style: "currency", currency, maximumFractionDigits: 2 }).format(amount); }
  catch { return `${currency} ${amount.toFixed(2)}`; }
}
