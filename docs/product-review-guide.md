# Product review guide — Let’s Go Central

## Open the visual review

Open [`central-ui-ux-concept.html`](../outputs/central-ui-ux-concept.html) in a browser. Use the left navigation to move across the proposed screens. Open **Build status** to see what has been implemented, what is sample UI, and what still needs setup or development.

The screens are **visual examples with illustrative data**. They help review information hierarchy, navigation, and workflow language. They are not connected to Supabase and are not screenshots of the current protected app routes.

## What is implemented in the application code

| Module | Current route | Implemented behavior | Not complete / needs setup |
|---|---|---|---|
| Authentication & workspace | `/login`, `/register`, `/auth/callback`, `/auth/complete-invitation`, `/auth/reset-password`, `/workspace` | Supabase Auth owns identity and signed JWT session lifecycle; SSR reads verified users from secure session cookies. Registration is invite-only, and the inviter assigns department and access. Sign-in, sign-out, password reset, protected routes, atomic organization onboarding, membership-only workspace switcher, and founder dashboard queries are implemented. | Local Supabase, migrations, Let’s Go Digitals founder membership, and configured Supabase Auth email delivery/redirect allowlist. The flows are code-reviewed but not live-verified in this checkout. |
| Sales & CRM | `/workspace/sales`, `/workspace/sales/<lead-id>` | Search, pipeline stage and value, lead details, timezone-aware next action, audit mutation, won conversion. | More complete deal management UX. |
| Clients | `/workspace/clients`, `/workspace/clients/<client-id>` | Directory, create client with primary contact, account health/notes, contact create/edit, client task timeline, projects and invoice balance. | Richer project/client collaboration. |
| Projects | `/workspace/projects`, `/workspace/projects/<project-id>` | Tenant-scoped list and detail, editable project brief/client/status/priority/dates/budget, linked delivery tasks, finance-permission-gated expense totals, and recent audited project history. | Project collaboration beyond linked task activity; local RLS verification. |
| Tasks | `/workspace/tasks`, `/workspace/tasks/<task-id>` | Tenant-scoped board; task-specific create/edit forms for title, delivery brief, project, active same-tenant assignee, status, priority, and due date; employee progress controls remain separate; append-only comments and audited activity. Project and assignee relationships are checked again in server actions. | Migration 021 must be applied; local policy/isolation verification and role-based browser review remain. |
| Content | `/workspace/content`, `/workspace/content/<item-id>` | Content-specific create form captures title, client/project, channel, format, draft copy, and planned date. Week/month calendar entries open their matching brief. Client association, content brief editing, review history, comment/approve/request-changes, and guarded draft → review → approved → scheduled → published transitions. Approval decisions cannot be bypassed by direct status editing. | Live database migration must be applied; media asset attachment and formal client-facing approvals remain future work. |
| Finance | `/workspace/finance` | Invoices and lines, payments, credit notes, refunds, expenses, aging, cash trend, CSV export. | Local policy/financial workflow verification. |
| Reports | `/workspace/reports` | Exact tenant-scoped sales stage counts, current client health snapshot, trailing-period on-time task rate, and assigned open/blocked/overdue task workload. | Migration 022 and local policy/isolation verification; no historical client retention or hours-based utilization until lifecycle dates and time/capacity tracking exist. |
| Team & access | `/workspace/team`, `/workspace/team/<member-id>`, `/workspace/team/roles` | Member detail, assigned-task history and exact workload counts, private audited monthly performance reviews, member access, custom permissions, owner transfer, invites. Three system-calculated KPIs currently cover completed tasks, on-time delivery, and owned won leads. | Department-specific metric definitions and production/concept/HR KPI workflows are still needed. Invitation email delivery, password reset email delivery, and complete onboarding require Auth configuration. |
| Attendance & Payroll | `/workspace/people`, `/workspace/attendance`, `/workspace/leave`, `/workspace/people/payroll`, `/workspace/people/payroll/statements/<entry-id>` | Unified People hub; self-service attendance and correction requests, HR attendance review, leave requests/approvals/balances, private effective-dated compensation, monthly draft/approve/pay-recording workflow, and employee-private printable pay statements. `hr.payroll.manage` is separate from attendance, leave, and finance permissions. | Scheduled shifts, holiday calendars, balance-aware approval rules, configured proration/statutory rules, payout integration, and payroll export. “Mark paid” records external completion; no money is transferred. |
| Leave & time off | `/workspace/leave` | Employees can submit leave requests, view their own history and annual balance; HR roles can review the organization queue, approve/decline, and set annual allocation. Notes are excluded from the audit payload. | Holiday calendars, custom leave accrual rules and balance-aware approval policy. |
| Workspace settings | `/workspace/settings` | Organization name, legal name, IANA timezone, and default currency, editable by organization managers and recorded in audit history. | Migration 026 and production policy verification; currency changes do not convert historical data. |
| Automations | `/workspace/automations` | Paused task rules, schedules, idempotent run records, retries, lead-created task events. | Worker secret and external scheduler configuration. |
| Integrations | `/workspace/integrations` | Tenant-scoped integration registry, Slack OAuth/token vault, send message action. | Provider credentials; generic webhooks and general background jobs. |
| AI | `/workspace/ai` | Read-only tenant context, member-owned history, confirmed task proposals, optional per-response cost estimates, and owner/admin monthly USD cap with pre-request reservations. | OpenAI configuration, current operator-entered model rates, and migration 024. Estimates are a guardrail, not invoice-grade reconciliation. |
| Files | `/workspace/files` | Private tenant library, permission checks, signed links, upload/delete actions. | Storage setup and live-environment verification. |
| Audit | `/workspace/audit` | Organization-scoped activity with action/entity/date filters; organization managers can download a logged JSON data export. | Migration 025, tenant isolation and production behavior still need verification. Export omits provider credentials, private AI history, Auth credentials and file contents. |

GitHub Actions run [#79](https://github.com/LetsGoConfidential/Let-s-Go.-Central-MVP-OS-System/actions/runs/45827211175) passed all 37 migrations, the seed, and 186 pgTAP assertions. The suite covers tenant visibility and writes, owner/member/manager boundaries, membership and role management, profile privacy, append-only tenant-scoped audit history, private HR review notes and employee KPI goals, member-private AI conversations/messages/task drafts, task-comment read/write permissions, invitation tenant visibility and manager/member/owner revoke permissions, content-review visibility, private file metadata and storage object read/upload policies, tenant-scoped integrations and automation history, authenticated denial from the credential vault, won-lead conversion, invoice item/payment state, cross-tenant finance ledger boundaries, attendance correction review, employee-private compensation, payroll snapshots, manual adjustments, approval/payment state transitions, private statements, and cross-tenant payroll isolation. Newer GitHub database workflow runs #98–#103 fail in `Verify tenant isolation and role policies`; the #103 public annotation reports only exit code 1. Pinning the workflow to Supabase CLI `v2.stable` did not resolve it. Database migrations and pgTAP source are unchanged from the last passing database run, so the failure is still being diagnosed; do not treat current CI as green. The local environment still has no valid `.env.local`, Supabase CLI, or Docker, and the suite does not replace browser-level checks of invitations, project/task/content workflows, dashboard aggregates, file upload/delete/download, or configured integrations. The shared app has keyboard-visible focus, a skip-to-main-content link, and reduced-motion support; this is an accessibility foundation, not a complete WCAG review. New team performance reviews are restricted by `team.performance.manage`; manager notes and compensation amounts are excluded from the tenant-wide audit feed. Treat **implemented in code**, **verified in CI**, and **verified in the target environment** as separate states.

## To review real application routes

1. Follow the local setup in [the walkthrough](./product-walkthrough.md) and sign in as a member of Let’s Go Digitals.
2. Open `/workspace` and select the organization from the membership switcher if more than one is available.
3. Use the live workspace sidebar, or append `?organization=<organization-id>` to module URLs.
4. Review the **coded route** for actual page behavior. Use the HTML concept to compare a proposed visual direction, not as evidence that a feature is live.

The authenticated preview needs `.env.local` values plus a running Supabase project with migrations applied. Run `pnpm preflight` to see which local prerequisites are missing before signing in. The static concept can be reviewed without these services, but its sample records do not represent live tenant data.

## Review notes template

For each change you want, capture:

- **Screen / location:**
- **What you see now:**
- **What you expected:**
- **Why it matters to the user:**
- **Priority:** must-have / should-have / later

Review the visual concept first, then compare the corresponding coded route. That will help separate a design change from a missing product behavior and fix both together.
