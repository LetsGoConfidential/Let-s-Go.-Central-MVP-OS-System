# Roster-aware leave usage

Updated 2026-12-14.

Leave approval and used-day summaries share a server-side workday calculation. It follows the employee's latest effective seven-day roster, excludes active organization holidays, and preserves a Monday-Friday default before a roster exists. Requests on roster off-days or active holidays keep the existing behavior: HR may approve them, and they do not deduct a paid day.

The `get_leave_usage` RPC returns team aggregates only to members with `hr.leave.manage`; other members receive their own totals. It does not return shift times or roster rows.

Migration: `20261214095526_roster_aware_leave_usage.sql`. GitHub Actions passed all 490 database assertions, including Sunday shifts, roster off-days, and tenant/self-only aggregate access. The migration was applied to the hosted Supabase project as version `20261214102653` after that CI pass. Local migration replay still requires Docker.

## Release follow-through

- The migration has passed CI and is applied to hosted Supabase. Check the Attendance & Payroll reference UI when the browser is reachable, then compare its sections with `/workspace/people`, `/workspace/attendance`, `/workspace/leave`, and `/workspace/people/payroll`.
- Walk through login, invited registration, HR permissions, a custom Sunday roster, leave request/review, and employee-only balance views with configured accounts.
- Keep payroll legal/statutory rules and actual bank transfers out of scope until they receive a jurisdiction-specific review and a separately configured payment provider.
