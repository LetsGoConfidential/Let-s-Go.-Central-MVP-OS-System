# MVP implementation plan

## MVP outcome

Let’s Go Digitals can use one secure workspace to manage a lead from first contact through a client engagement, plan delivery work, coordinate content and tasks, track invoices and expenses, and see the business state on a founder dashboard. A second organization can be created without changing code, and cross-tenant access is blocked by Supabase Row Level Security (RLS).

## Current verification — 2026-12-15

- Main includes a department-filtered attendance roster, a sample dashboard at `/preview/attendance-payroll`, and a payroll breakdown grouped by currency. The preview uses fictional data.
- CRM lead intake is available at `POST /api/integrations/crm/leads`. It requires a Supabase user JWT, an organization ID and an idempotency key. The integration guide is in `/workspace/integrations`. Imports create new leads assigned to the caller and do not update existing leads.
- Hosted Supabase migration `20261215111637` is applied and matches the repository. A rollback-only hosted test verified creation, retry, audit logging, cross-tenant denial and ordinary-member denial. The migration adds a private receipt table and permission-checked RPC.
- The hosted workspace has three organizations and one Auth user. Let’s Go Digitals is the intended default; two other workspaces are empty. I left those records intact. A shared resolver now preserves explicit tenant selection and defaults to Let’s Go Digitals across 29 workspace pages.
- Supabase security checks report no critical findings. Leaked-password protection remains disabled, and the dashboard reports authenticated `SECURITY DEFINER` RPCs. A live function-catalog check found no anonymous-callable definer functions and confirmed every such function pins `search_path` and checks caller identity where authenticated access is granted.
- Local lint, type checks, production build, route smoke checks and new unit tests passed. The full GitHub Actions database run and a real external CRM-to-app request remain unverified. Public deployment, provider setup and browser-based sign-in/invitation checks remain outstanding.

## Previous data and deployment boundary — 2026-12-14

- Supabase project `xgxmiadvoebmxlfejfci` is the product's only hosted data platform. Supabase manages the PostgreSQL engine; the app does not connect to a separate database. Auth, tenant records, and private file storage are hosted in this project.
- The project is currently `ACTIVE_HEALTHY`. Live Supabase checks confirm all 84 repository migrations are applied through `20261214114209` (`attendance_month_summary`). One confirmed demo Auth user and one active owner membership are present in the founder tenant; password sign-in is not verified. The hosted database policy and security checks are recorded in [product review guide](product-review-guide.md).
- GitHub Actions uses an isolated Supabase stack to replay the migration chain and run pgTAP. This is test infrastructure, not customer data.
- `.env.local` contains the public Supabase URL/key and employee bank-encryption key. It is missing `SUPABASE_DB_URL` and `SUPABASE_SERVICE_ROLE_KEY`: local CLI migration preview and local server-side user invitation/provisioning are blocked until those private values are configured. Supabase MCP verified the hosted migration ledger; the missing local URI does not mean the migrations are absent remotely.
- The standalone `/login` and invite-only `/register` routes are available before workspace entry. Local HTTP checks confirm both render, `/` redirects signed-out users to `/login`, and `/workspace/people` redirects signed-out users back to login. A live founder browser-cookie walkthrough and invited-user email delivery still need manual verification; email delivery depends on Supabase Auth configuration.
- Latest pushed code is `76d0791` on `main`. The preceding database workflow passed 506 planned tenant, role, and attendance assertions on `67ce8b7`; GitHub checks for newer commits have not been retrieved in this environment. Current local evidence includes lint, production build, route smoke checks, payroll CSV, bank-encryption, Auth pagination, attendance time and roster, and task deadline and email tests. Task forms now resolve calendar dates in the workspace timezone, and email notifications use the tenant timezone with a labeled UTC fallback. The founder/HR People overview includes scheduled/checked-in/completed/late counts, approved-leave-aware follow-up, live team hours, and holiday-aware attendance labeling.
- Remaining release setup includes enabling Supabase leaked-password protection, configuring private server-side keys for local invite operations, completing a real browser sign-in/invitation walkthrough, reviewing the requested attendance/payroll reference UI when browser access is available, and confirming deployment, backups, monitoring, and provider email delivery. Pushes to `main` currently trigger checks only; no deployment workflow is present.

The dated verification history below is retained as a chronological record; the current hosted state is summarized above and in the [product review guide](product-review-guide.md).
## Phase 0 — foundation (started)

- [x] Choose the stack and document tenant/security boundaries.
- [x] Scaffold the Next.js + TypeScript application and Supabase local project.
- [x] Build a responsive founder dashboard shell following the Figma visual language.
- [x] Add initial tenant-scoped schemas, RLS helpers, role model, and audit triggers.
- [x] Seed the Let’s Go Digitals workspace with clearly illustrative sample records.
- [x] Add Supabase SSR clients, sign-in/sign-out, and a protected workspace entry point.
- [x] Show a safe, actionable setup state when Supabase is not configured; keep sign-in and password reset disabled instead of throwing during the login flow.
- [x] Add setup notes for attaching the first authenticated founder account to the seeded tenant.
- [x] Add the authenticated founder workspace with tenant-scoped client, lead, project, task, review, and audit counts.
- [ ] Apply the migration locally and inspect Supabase policy behavior.
- [ ] Create local auth account and attach it as owner of the seeded tenant.
- [x] Add repeatable pgTAP checks for cross-tenant reads/writes and member write restrictions, plus a GitHub Actions database verification job.
- [x] GitHub Actions applied all 33 migrations and seed fixtures, then passed 131 pgTAP checks for tenant isolation, owner/member/manager permissions, membership and role boundaries, private HR reviews and AI conversation/message/draft access, task-comment write/read permissions, content-review visibility, private file metadata and storage objects, integration and automation histories, credential-vault access denial, won-lead conversion, finance ledger rules, CRM record boundaries, tenant-safe project/task/content reads, links, and assignments, KPI goals, department assignment, leave authorization, attendance self-service, HR visibility, and cross-tenant attendance denial (run #68, commit `842ad8d`).

## Phase 1 — secure product access

- [x] Sign-in, sign-out, session refresh, and protected workspace entry.
- [x] Password reset email, callback session exchange, and authenticated password update (12-character minimum).
- [x] Workspace switcher on the founder dashboard lists only active memberships; signed-in users without a workspace can onboard through the atomic `create_organization` RPC.
- [x] Invite new members by email, accept invitations against the authenticated email, revoke pending invitations, update roles, and suspend members.
- [x] HR-granted `hr.people.invite` can invite regular members; manager/admin invitations remain restricted to owner/admin.
- [x] Custom role editor and assignment with separate workspace, finance, KPI, HR, invitations, and assigned-task permissions.
- [x] Owner transfer flow: current owner confirms the transfer; former owner becomes an admin.
- [x] Owner/admin workspace settings for organization name, legal name, IANA timezone, and default currency with audited updates.
- [x] Add a migration-backed TypeScript schema snapshot for all public tables, enums, and RPCs.
- Regenerate the snapshot from local Supabase and wire typed clients/accessors after migrations are applied.
- Acceptance: unauthenticated requests cannot read tenant data; a user in tenant A cannot list or mutate tenant B data, even by changing request parameters.

## Phase 2 — core agency workflow

- [x] CRM lead list: source, stage, estimated value, owner, company search, create, and stage update (audited mutations).
- [x] Tenant-checked pipeline summary query for all active leads (not just the visible 100-row list).
- [x] Convert a won lead atomically into a client, optional primary contact, and won deal; repeat requests return the existing client.
- [x] Lead detail view with organization-timezone follow-up dates and won-deal/client links.
- CRM lead detail, deal tracking, next-action workflow, and won conversion.
- [x] Client directory, create-client-with-primary-contact, currency-aware service value, and client detail contacts/projects/invoice balance view.
- [x] Client health/notes editing, active task timeline, and contact editing.
- [x] Project delivery: tenant-scoped list/create/detail/edit, client link, scope, dates, priority, budget, linked task roll-up, permission-gated expenses, and audit history.
- [x] Task workflow: tenant-scoped board/create/assignment, project link, due date, priority, blockers, editable task details, and append-only comment activity.
- [x] Assign tasks to active same-tenant internal members; database trigger rejects cross-tenant or client assignments.
- [x] Assigned-task employee role can view only their own assigned tasks, update status, and add progress notes; database functions and row policies reject coworker and cross-tenant access.
- [x] Content workflow foundation: tenant-scoped content list/create and draft/review/approved/scheduled/published state changes.
- [x] Content calendar weekly/monthly views, client association, scheduling dates, and publish-status updates.
- [x] Content item detail, client/project association, editable caption, and append-only review comments/approval/change requests.
- Acceptance: a lead can be qualified and converted once; a project/task/content record always remains in its tenant; the dashboard can explain every shown count.

## Phase 3 — finance, team, and founder dashboard

- [x] Draft invoices, issue status, immutable partial/full payment entries, and expense capture.
- [x] Derive invoice balances and payment state in PostgreSQL; reject cross-currency and over-balance payments.
- [x] Show monthly revenue received, receivables, expenses, and estimated cash profit by currency on the founder dashboard.
- [x] Receivables aging grouped by currency and overdue interval; six-month cash-flow trend for payments and expenses.
- [x] Itemized draft invoices with database-calculated subtotals and atomic invoice-plus-first-line creation.
- [x] Tenant- and finance-permission-checked invoice and line-item CSV export.
- [x] Immutable credit notes reduce outstanding balances without altering issued invoice history.
- [x] Immutable refunds linked to original payments, capped at remaining payment value, and reconciled into invoice balances and net cash reporting.
- [x] Basic team workload view from live assigned open, overdue, and completed task counts.
- [x] Team detail page with assigned work counts and a private, audited monthly performance check-in.
- [x] Employee KPI goal table and scorecard for completed tasks, on-time delivery, and owned won leads; employee self-read, manager edit, tenant isolation, audit logging, and organization-timezone periods are implemented.
- [x] Department and job-title-matched KPI templates, organization-managed custom department KPI definitions, per-employee goals, evidence-bearing updates, and department/period-filtered KPI report plus CSV export are implemented. Custom goals remain human-reviewed and never trigger compensation changes automatically.
- [x] Replace authenticated dashboard fixture values with server-side tenant-scoped counts, monthly finance totals, receivables aging, and six-month cash-flow trends.
- [x] Add a permission-gated founder People snapshot for organization-timezone active attendance, pending leave approvals, and latest payroll run state; omit salary amounts from overview cards.
- [x] Add scoped reports for current sales outcomes and client health, trailing-period task timeliness, and exact assigned team workload; label snapshots and measurement limits clearly.
- Acceptance: money values use tenant currency, all aggregates respect tenant and date filters, and no metrics claim profit without expenses being included.

## Phase 4 — operational foundation

- [x] Organization-scoped audit history with action, entity, and date filters.
- [x] Private tenant file library with organization-prefixed storage paths, permission-checked upload/delete, and expiring signed links.
- [x] Tenant-scoped integration registry with credential-safe writes; connected state remains unavailable until provider OAuth is configured.
- [x] Manual task automation builder with paused-by-default rules, idempotency, per-attempt actor/result records, retry limits, and pause controls.
- [x] Hourly, daily, and weekly task schedules with a service-role-only Postgres worker, bounded batches, idempotent runs, bounded retry attempts, and a bearer-secret-protected endpoint.
- [x] New-lead event trigger queues one idempotent task run per enabled rule, with optional company-name task title tokens.
- [x] Slack OAuth callback with signed state, server-side AES-GCM encrypted credentials, and refresh-token rotation support.
- [x] Send a Slack message from the connected workspace to a channel where the bot is a member.
- External event/webhook integrations and general-purpose background jobs.
- [ ] Email, WhatsApp Business, and CRM connectors using provider adapters, consent, OAuth/API scopes, webhook validation, idempotency, and retries; avoid claiming universal software connectivity.
- [x] Role-aware founder/admin/HR/sales/manager/employee home views within one account and shared navigation shell. The workspace overview renders finance and organization health to finance-authorized leaders, HR workflows to HR-authorized roles, owned lead/content queues by department, and self-assigned task summaries for employees; module links are permission-filtered while server actions and RLS enforce access.
- [x] Production content assignment to active same-organization members; assigned production members can read only their own content and review history, edit their own draft or manager-requested revision, and submit it for review. Managers with `workspace.write` retain the team view. Database validation rejects cross-tenant or inactive owners and RLS scopes review history through its parent content record. Assigned production edits use a security-definer RPC and cannot change assignment, client/project links, scheduling, approval, or publish state.
- [x] Employee leave requests and role-gated approval queue with custom `hr.leave.manage` grants and privacy-conscious audit payloads.
- [x] Organization holiday calendar with active dates visible to employees, HR-managed audited updates, tenant isolation, and weekdays excluded from approved leave usage. Migration 059 and seven additional database assertions pass in Database tests #148.
- [x] Paid leave approval now locks the employee/year/type allocation, calculates requested and already-approved weekdays excluding active organization holidays, rejects missing or insufficient balances, and accounts for morning/afternoon half-day requests at 0.5 day. Employees can cancel their own pending requests; other members’ requests remain protected by RLS. Unpaid leave is exempt. Migrations 060–061 and all 358 tenant/role assertions pass in Database tests #155; Application checks #19 pass. Migration 062 adds HR-configurable monthly/annual accrual, employee-private event/balance visibility, a retry-safe service worker, and locks policy terms after the first posting. [Database tests #158](https://github.com/LetsGoConfidential/Let-s-Go.-Central-MVP-OS-System/actions/runs/46845867803) pass all 368 tenant/role assertions, and [Application checks #22](https://github.com/LetsGoConfidential/Let-s-Go.-Central-MVP-OS-System/actions/runs/46845867725) pass.
- [x] Employee daily check-in/check-out with organization-local work dates, self-only history, separately permissioned HR team visibility, and audited changes.
- [x] Annual leave allocation, half-day adjustments, current-year weekday usage and balance display; HR-only writes, employee self-view, tenant isolation, and audit history are verified in CI. Attendance corrections are covered by the all-migrations RLS suite, including run #145. Compensation history and manual monthly payroll workflows are implemented with independent HR permissions.
- [x] Payroll CSV export for approved/paid runs checks `hr.payroll.manage`, is tenant/run scoped, formula-safe, bounded, omits bank details, and appends privacy-minimal audit metadata. Migration 058 passed Database tests #147 and Application checks #11. Statutory calculations and payment-provider integration remain separate work.
- Acceptance: each integration/automation execution has a tenant, actor/source, result, and retry state.

## Phase 5 — AI and hardening

- [x] Read-only AI Command Center with a server-only OpenAI Responses adapter, tenant-scoped context, member-owned conversation history, token usage, and per-member rate limiting.
- [x] AI-generated task draft with editable fields, short expiry, explicit confirmation, permission-checked atomic task creation, and audit logging; AI cannot create records directly.
- [x] Optional per-response AI cost estimate from operator-configured input/output token prices for the selected model.
- [x] Organization owner/admin monthly USD cap with service-role-only serialized reservations, token-use settlement, permission-gated configuration, and audit trail.
- Automatic price catalog updates and invoice-grade provider reconciliation remain future work; maintain the configured model rates manually.
- [x] Organization-manager JSON export with RLS-scoped data, a recorded audit event, explicit sensitive-data exclusions, and bounded download size.
- Error monitoring, rate limiting beyond AI request claims, tenant deletion, backups, a complete accessibility review, and tenant isolation review.
- [x] Add global keyboard-focus visibility, a skip-to-main-content link, and reduced-motion support as accessibility foundations; a complete WCAG review remains a release gate.
- Acceptance: AI cannot retrieve cross-tenant records; tool writes require explicit user confirmation and are auditable.

## MVP release gates

1. Verify the latest pushed migration, seed, and pgTAP workflow before release; hosted migration application alone does not replace the all-migrations CI suite.
2. CI verifies two-tenant visibility/write boundaries and owner/member/manager checks across major operational areas, including HR and attendance. A catalog assertion now fails if any public organization-owned table lacks RLS; expand role-specific policy coverage as new tables and permissions are added.
3. Exercise invitation, lead conversion, project/task/content flow, invoice/expense flow, and dashboard aggregate consistency in the configured app. CI does not replace a configured browser workflow review.
4. Configure production secrets and backups; deploy behind an invite-only pilot for Let’s Go Digitals.
5. Capture operational feedback, then prioritize the next slice from real use.

## Latest verified implementation slice

The public root opens `/login` for signed-out visitors and sends signed-in users to `/workspace`; the invite-only `/register` route remains available before workspace entry. Attendance & Payroll is present in all 30 authenticated workspace main navigations, with a smoke assertion for organization-scoped People links, and the founder overview shows only permission-gated attendance, pending-leave, and latest-payroll status. Department and job-title fields drive team queue and KPI template choices. Local lint, TypeScript, production build, and the full route smoke suite pass. Supabase is `ACTIVE_HEALTHY` with 81 migrations through `20261214080054`; GitHub [Application checks](https://github.com/LetsGoConfidential/Let-s-Go.-Central-MVP-OS-System/actions/runs/49251969131) and [Database tests](https://github.com/LetsGoConfidential/Let-s-Go.-Central-MVP-OS-System/actions/runs/49251969128) pass for the navigation smoke-test commit `747d634`. The local CLI still needs `SUPABASE_DB_URL`, invitation administration needs `SUPABASE_SERVICE_ROLE_KEY`, a live cookie/session and invited-email walkthrough remain open, and leaked-password protection is not enabled.

Migration 070 initially narrowed audit-log reads to organization managers; Database tests #193 showed that this also hid leave and payroll audit entries from the HR roles that performed those actions. Migration 071 now grants HR read access only to audit entity types covered by `hr.leave.manage`, `hr.attendance.manage`, or `hr.payroll.manage`; owners/admins retain full tenant audit access and direct client writes stay denied. The audit page is available to these HR roles, with exports remaining organization-manager-only. The SQL suite adds assertions for payroll-event visibility and finance-event exclusion. [Database tests #194](https://github.com/LetsGoConfidential/Let-s-Go.-Central-MVP-OS-System/actions/runs/46884732311) and [Application checks #58](https://github.com/LetsGoConfidential/Let-s-Go.-Central-MVP-OS-System/actions/runs/46884732214) both pass on commit `4e8dfc8`; local lint, TypeScript, and production build also pass.

Migration 059 adds a tenant-scoped organization holiday calendar with HR-only audited changes, active dates visible to organization members, and holiday exclusion in approved leave weekday balances. The seven new tenant/role/audit pgTAP assertions pass in [Database tests #148](https://github.com/LetsGoConfidential/Let-s-Go.-Central-MVP-OS-System/actions/runs/46834816929). Application checks #12 also pass. Migration 060 adds balance-enforced paid leave approvals; the suite passes all 348 assertions in [Database tests #150](https://github.com/LetsGoConfidential/Let-s-Go.-Central-MVP-OS-System/actions/runs/46836792436), and Application checks #14 pass after commit `2cd3360` corrected an ambiguous PL/pgSQL variable found by Database tests #149. Migration 061 adds half-day selection, same-date/part constraints, 0.5-day balance accounting, and audited half-day details. Commit `c09b4e0` adds employee self-cancellation for pending requests, restricted through the existing RLS policy. [Database tests #155](https://github.com/LetsGoConfidential/Let-s-Go.-Central-MVP-OS-System/actions/runs/46841812844) pass all 358 assertions and [Application checks #19](https://github.com/LetsGoConfidential/Let-s-Go.-Central-MVP-OS-System/actions/runs/46841813022) pass on `main`. Migration 062 adds recurring accrual policies, service-worker processing, idempotency, policy-term locking, audit history, and employee-private accrued balance visibility. [Database tests #158](https://github.com/LetsGoConfidential/Let-s-Go.-Central-MVP-OS-System/actions/runs/46845867803) pass all 368 assertions, and [Application checks #22](https://github.com/LetsGoConfidential/Let-s-Go.-Central-MVP-OS-System/actions/runs/46845867725) pass. Local lint, TypeScript, and production build pass. The previous payroll CSV migration is covered by Database tests #147 and Application checks #11.

The ignored `.env.local` has the public Supabase URL/key and worker secret, but `SUPABASE_DB_URL` and `SUPABASE_SERVICE_ROLE_KEY` remain absent. The hosted migration history was previously absent, so hosted schema application, founder provisioning, and live sign-in/role verification remain pending. Configure Auth email delivery and `/auth/callback`, Slack credentials, AI provider/model and token prices, and a scheduled `POST /api/automation/worker` before enabling those services.

On 2026-12-02, commit `5943c7a` added migration 063 for production-content owner visibility, review-note privacy, and active same-tenant assignee validation, plus a manager assignment form and a production navigation entry. The first database run exposed text UUIDs in test fixtures; commit `515f729` fixed the fixture casts. [Database tests #169](https://github.com/LetsGoConfidential/Let-s-Go.-Central-MVP-OS-System/actions/runs/46856437844) pass all 374 tenant/role assertions; [Application checks #33](https://github.com/LetsGoConfidential/Let-s-Go.-Central-MVP-OS-System/actions/runs/46856438130) pass lint, type-check, production build, and route smoke tests. The target hosted Supabase project still needs its private database URI and service-role key; migration 063 is CI-verified, not hosted-applied.

Commit `1e76052` adds a pgTAP catalog guard that fails if a public table with `organization_id` has row-level security disabled. [Database tests #196](https://github.com/LetsGoConfidential/Let-s-Go.-Central-MVP-OS-System/actions/runs/46886406692) applied all 71 migrations and passed 426 assertions; [Application checks #60](https://github.com/LetsGoConfidential/Let-s-Go.-Central-MVP-OS-System/actions/runs/46886406795) passed. Local lint, TypeScript, and production build also pass. The test environment is GitHub Actions’ isolated local Supabase instance: the production Supabase project is still not connected for migration application or live sign-in verification because its private `SUPABASE_DB_URL` and `SUPABASE_SERVICE_ROLE_KEY` are absent from `.env.local`.

Commit `5877c40` adds global MIME-sniffing, anti-framing, referrer, browser-permission, and production HSTS response headers. The production route smoke suite now verifies those headers along with public login/registration pages, safe auth callback handling, and unauthenticated redirects for all protected workspace areas. [Application checks #62](https://github.com/LetsGoConfidential/Let-s-Go.-Central-MVP-OS-System/actions/runs/46888160055) and [Database tests #198](https://github.com/LetsGoConfidential/Let-s-Go.-Central-MVP-OS-System/actions/runs/46888159908) pass on `main`; the database job applied all 71 migrations and passed all 426 pgTAP assertions. Local lint, type-check, production build, and loopback route smoke checks pass. The hosted Supabase setup remains pending its private database URI and service-role key.

Commit `48eb56c` makes thrown Supabase transport/client failures in the Auth callback, invitation acceptance, and invitation password setup fail into clear sign-in/invitation states instead of a framework error page. The smoke runner now points its Auth client at an unreachable local test endpoint and verifies that a failed code exchange redirects safely without contacting the configured customer project. Local lint, type-check, production build, and route smoke checks pass. [Application checks #64](https://github.com/LetsGoConfidential/Let-s-Go.-Central-MVP-OS-System/actions/runs/46889798129) and [Database tests #200](https://github.com/LetsGoConfidential/Let-s-Go.-Central-MVP-OS-System/actions/runs/46889797897) pass on `main`. Hosted sign-in and invitations remain unverified until private Supabase database/service credentials and email delivery settings are configured.
