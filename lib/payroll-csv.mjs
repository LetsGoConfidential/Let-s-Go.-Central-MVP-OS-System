function csvCell(value) {
  let text = value === null ? "" : String(value);
  if (/^[\s]*[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return `"${text.replaceAll('"', '""')}"`;
}

export function buildPayrollCsv({ run, entries, names, attendanceByMember, includeAttendance }) {
  const heading = [
    "Pay period start", "Pay period end", "Payroll status", "Employee", "Currency",
    ...(includeAttendance ? ["Attendance days present", "Elapsed attendance hours"] : []),
    "Base salary", "Monthly allowance", "Bonus", "Other additions", "Deductions", "Net pay",
  ];
  const rows = entries.map((entry) => [
    run.period_start,
    run.period_end,
    run.status,
    names.get(entry.member_id) ?? "Team member",
    entry.currency.trim(),
    ...(includeAttendance ? [
      attendanceByMember.get(entry.member_id)?.days_present ?? 0,
      Number((Number(attendanceByMember.get(entry.member_id)?.elapsed_seconds ?? 0) / 3600).toFixed(2)),
    ] : []),
    entry.base_salary,
    entry.monthly_allowance,
    entry.bonus_paid,
    entry.other_additions,
    entry.deductions,
    entry.net_pay,
  ].map(csvCell).join(","));
  return `\uFEFF${[heading.map(csvCell).join(","), ...rows].join("\r\n")}`;
}
