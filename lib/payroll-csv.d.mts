export type PayrollCsvRun = {
  period_start: string;
  period_end: string;
  status: string;
};

export type PayrollCsvEntry = {
  member_id: string;
  currency: string;
  base_salary: number;
  monthly_allowance: number;
  bonus_paid: number;
  other_additions: number;
  deductions: number;
  net_pay: number;
};

export type PayrollCsvAttendance = {
  days_present: number;
  elapsed_seconds: number;
};

export declare function buildPayrollCsv(options: {
  run: PayrollCsvRun;
  entries: PayrollCsvEntry[];
  names: Map<string, string>;
  attendanceByMember: Map<string, PayrollCsvAttendance>;
  includeAttendance: boolean;
}): string;
