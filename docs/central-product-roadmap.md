# Let’s Go Central — Segment roadmap

This roadmap is the working sequence for finishing the product UI and implementation. The existing Figma direction remains the visual reference; the implementation keeps one workspace shell and adapts navigation, access, and page actions to the current role and department. Every implemented item still needs a configured-tenant workflow review before production.

## Product-wide rules

- Supabase Auth owns identity, email verification, password reset, and signed JWT session lifecycle. Registration is invite-only; founder/admin/authorized HR assigns the role and department before the member enters the workspace.
- Each mutation form belongs to its domain and uses that domain’s fields, validation, permissions, and confirmation state. Do not reuse a generic “edit everything” modal across records.
- Keep create, edit, approve, issue, publish, record-paid, and delete actions separate where business meaning or audit requirements differ.
- Enforce access in server actions and PostgreSQL RLS. UI visibility alone is never an authorization boundary.
- Verify keyboard access, responsive layout, pending/error/success states, duplicate submission, tenant scoping, and role behavior for each segment.

## Delivery order and acceptance

| Step | Segment / routes | Segment-specific form and modal inventory | Acceptance / next work |
|---|---|---|---|
| 1 | Login & invited registration: `/login`, `/register`, `/auth/callback`, `/auth/complete-invitation`, `/auth/reset-password` | Login: email + password; invite setup: new password + confirmation; reset request: email; password update: new password + confirmation. No public role picker or open self-signup. | Keep Auth JWT/session inside Supabase SSR; validate field lengths, safe callback paths, canonical reset origin, email verification, recovery, and expired-link states. Verify missing-config preview. |
| 2 | Founder overview: `/workspace` | Create menu routes to the correct sales, client, project, task, content, or finance form. | Check organization switcher, permission-filtered metrics, date/currency labels, empty states, and create destinations. |
| 3 | Sales & CRM: `/workspace/sales`, `/workspace/sales/[leadId]` | Lead: company, contact, source, stage, owner, value, follow-up date/action; deal stage and close actions stay distinct. | Review field coverage, stage guards, won conversion idempotency, owner selection, timezone, and action feedback. |
| 4 | Clients: `/workspace/clients`, `/workspace/clients/[clientId]` | Client: legal/display name, industry, website, monthly value, optional primary contact. Contact: name, email, phone, title, primary flag. Profile: health, service value, notes. | Keep client and contact fields separate; verify primary contact constraints and client task/project context. |
| 5 | Projects: `/workspace/projects`, `/workspace/projects/[projectId]` | Project: client, name, scope, status, priority, dates, budget. Expense: amount, currency, category, date, description, receipt. | Check client scope, date/status validation, finance-only expenses, audit, and linked tasks. |
| 6 | Tasks: `/workspace/tasks`, `/workspace/tasks/[taskId]` | Task: title, brief, project/client, assignees, priority, status, due date, blocker. Progress is a status transition plus append-only comment. | Employees see only assigned tasks and narrow progress controls; verify history is append-only. |
| 7 | Content: `/workspace/content`, `/workspace/content/[itemId]` | Content: title, client/project, channel, format, draft copy, planned date. Review: decision + feedback. | Create/edit forms and approval transitions are implemented. Verify channel-specific formats, calendar timezone, approval history, permissions, responsive calendar, and add private media asset linking. |
| 8 | Attendance & Payroll / HR: `/workspace/people`, `/workspace/attendance`, `/workspace/leave`, `/workspace/people/payroll`, `/workspace/people/documents` | Attendance: check-in/out, correction request/review. Leave: dates, type, half-day, reason, approval/allocation. Payroll: effective compensation, increment/bonus, draft adjustments, approval/payment record. HR document: member, category, file, employee-visible. | One People hub with separated tabs, least-privilege visibility, employee self-service, private pay/docs, and timezone-aware workday. Make clear that recording paid does not transfer money. Schedules/holidays are later. |
| 9 | KPI & Team: `/workspace/team`, `/workspace/team/[memberId]`, `/workspace/team/roles` | Invite: email, name, department, approved role. Role: permission set. KPI goal: metric, target, unit, period. Review: scores, highlights, growth focus, private manager notes. | Align panels by permission; department filters are not security boundaries. Validate KPI definitions and protect HR details. |
| 10 | Finance & billing: `/workspace/finance`, `/workspace/finance/templates`, `/workspace/finance/invoices/[invoiceId]` | Invoice/quote: client, number/PO, dates, currency, grouped lines, quantities, unit rates, tax, custom fields, notes/terms, signature, recurrence. Payments, credits, refunds, expenses, and templates each use their own form and immutable/approval rules. | Next UI: reusable template chooser/editor, PDF preview/print, issue/lock flow, quote send/accept/decline/conversion. No external send until configured. |
| 11 | Reports: `/workspace/reports` | Period and supported department/member/client filters; export settings are a separate permission-gated action. | Define grain, source, denominator, timezone, and freshness per metric; avoid unsupported retention/utilization claims. |
| 12 | Integrations: `/workspace/integrations` | Provider-specific connect/disconnect, scopes/consent, sync, and test actions; no generic shared credential form. | Slack foundation exists. Add email, WhatsApp Business, and CRM one connector at a time with signature checks, idempotency, retry, revocation, and audit. |
| 13 | Automations: `/workspace/automations` | Typed trigger, conditions/actions, schedule, pause/resume, manual run, retry. | Verify actor/source/result/retry, tenant checks, idempotency, authorization, and failure recovery. |
| 14 | AI Command Center: `/workspace/ai` | Prompt, editable task proposal, explicit confirm; budget settings owner/admin only. | Keep context tenant/permission-scoped; no autonomous external messages or writes; verify limits and cost estimates. |
| 15 | Files, audit, settings: `/workspace/files`, `/workspace/audit`, `/workspace/settings` | File metadata, audit filters/export, organization settings each have distinct fields and controls. | Verify expiring URLs, export exclusions, audit integrity, settings permissions, retention/backups. |

## Release checklist

1. `pnpm lint`, `pnpm exec tsc --noEmit`, `pnpm build`, and `pnpm db:test` pass; GitHub migration/RLS workflow is green.
2. Founder, HR, sales, manager, production, and employee accounts see only allowed screens and fields.
3. Segment create/edit forms use the correct fields and validation and are browser-reviewed.
4. Apply/review migrations in the configured customer Supabase project; verify invitation and password recovery end to end.
5. Confirm deployment, backups, error monitoring, accessibility/privacy review, and live provider connectors before a customer pilot.

Current code status by route is maintained in the [product review guide](product-review-guide.md). The latest UI/validation slice completes task creation and detail editing with project and active teammate assignment. Continue next with content calendar and review usability, then the People hub, Team/KPI, Finance templates and billing flows, reports, integrations, automations, AI, files, audit, and settings. Every step still requires the release checks above; code completion does not imply live tenant verification.
