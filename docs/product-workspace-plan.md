# Let’s Go Central product workspace plan

## Access model

- One sign-in and one organization workspace shell; the user's work email is the login ID.
- No open registration. An owner or authorized organization administrator invites the email and assigns base access/department; an explicitly authorized HR/custom role may invite regular members only. The invitee sets a password through the verified invitation link.
- A role changes which screens and actions are available, but server authorization and database RLS remain the security boundary.
- Owner/founder: company overview, organization controls, finance and all team dashboards.
- Admin: organization membership and settings plus explicitly granted operational access.
- HR: employee profile, attendance, leave, HR documents, compensation approvals and payroll only through separately granted keys. Salary/bank details are private and never copied into audit logs.
- Sales: lead and deal pipeline, assigned accounts, quotations, proposals and follow-ups.
- Manager: assigned department workload, task blockers, delivery and team KPI review; no implicit payroll or private HR access.
- Production: task queue and project/content assignments, with editor and graphics designer subteams.
- Concept: brief, idea, strategy and approval work queues, separated from production where useful.
- Employee: own daily tasks, KPI goals, leave and attendance, with no access to another employee's private HR data.

## Department directory

Use configurable department names, initially Sales, HR, Management, Production (Editing, Graphics Design), Concept/Strategy, and Operations/Finance. A member may have a primary department and optional workgroups; permissions are independent of department labels.

## Product areas

1. Founder Overview: company and department KPIs, pipeline, delivery risk, finance and recent audit activity.
2. Sales & CRM: lead source, owner, stage, value, probability, next action/date, contact, account, loss reason, conversion and follow-up automation.
3. Invoices & Billing: quotations/estimates, proforma invoices, tax invoices, receipts, sales orders, delivery challans, credit notes, five reusable templates, recurring draft policy and reports. See `invoice-billing-spec.md`.
4. Attendance & Payroll: employee check-in/out and history, organization shifts/work hours, corrections, one Leave & time off subarea, balances/accruals, private statements, compensation history, and a human-reviewed monthly pay run. The current app records the payroll operator's external payment completion; it does not execute bank transfers, calculate statutory deductions, or provide configurable proration.
5. HR: employee directory, invitation/onboarding, department and roles, private employee documents, attendance/leave oversight, complete employee shift rosters, compensation history, second-person compensation proposal approvals, payroll drafts and approvals, KPIs, and private audit history. Statutory payroll rules and payment-provider integration remain planned.
6. Team & KPI Reports: daily task updates, department/member scorecards, goal/actual/trend, workload, review notes with privacy boundaries, team and client reports.
7. Documents & Reports: company files, invoices, reviewed client reports, department reports, proposals, contracts and payroll documents.
8. Automations & Integrations: permission-checked task/CRM actions and provider adapters. External messages remain human-approved until provider setup and consent policy exist.

## Current implementation baseline

Existing: invitation-backed membership, email/password sign-in and recovery, verified invitation password setup, base owner/admin/manager/member roles, custom permissions including controlled HR invitations and payroll access, invite-time department assignment, role/department-aware dashboard, finance permission-gated overview, task-based workload, employee KPI goals for task completion/on-time delivery/won leads, private reviews, leave requests/review/balances and accruals, attendance check-in/out/corrections, employee-private compensation history, monthly draft/approved/paid payroll workflow with private printable statements and audited CSV export, invoices/payments/credits/refunds, private tenant files, reports, audit, task automations, integration registry, Slack foundations, and assigned production content editing/submission with review history.

Next: schedule-specific attendance policy; payroll proration/statutory review; provider-backed email, WhatsApp Business and CRM connectors; and expanded role/department walkthroughs against the configured Supabase environment. Organization holiday calendars, half-day leave, holiday-aware approval, recurring leave accrual, payroll CSV export, department-specific KPI templates/scorecards and filters, attendance corrections, second-person compensation proposals, and seven-day shift roster editing are implemented. The roster migration passed all 398 assertions in Database tests #178; Application checks #42 passed. External payout remains a separately reviewed financial workflow.

This is a multi-sprint plan, not a promise that a compliant payroll and integrations platform is production-ready in four days. Each feature ships with permissions, tenant isolation checks, browser walkthrough, and an explicit live-environment gate.
