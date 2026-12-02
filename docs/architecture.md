# Let’s Go Central MVP architecture

## Product boundaries

Let’s Go Central is an agency operating system. Let’s Go Digitals is the first customer workspace, represented by an ordinary organization record. There are no customer-specific tables or branches. Domain modules share an organization boundary and link through stable IDs.

## Decisions

| Area | MVP decision | Why |
|---|---|---|
| Web | Next.js 16 App Router + TypeScript | Server-rendered app shell with typed domain boundaries and room for interactive client components |
| Identity | Supabase Auth with its signed JWT access/refresh session | Email/password and invitation flows fit the first team; identity is separate from organization membership. Supabase owns JWT signing, rotation, and verification; the app does not mint custom bearer tokens. |
| Data | Supabase-managed PostgreSQL | Relational links, constraints, reporting queries, and JSON for flexible provider payloads |
| Tenant isolation | Shared database, `organization_id` on every tenant-owned row, PostgreSQL RLS | Low operational overhead for the first tenant while enforcing tenant boundaries in the database |
| Authorization | Organization membership roles plus permission keys; RLS-backed helpers | Simple defaults for owner/admin/manager/member/client, with per-organization custom roles |
| Files | Supabase Storage, private buckets, tenant-prefixed paths | Keep client assets private; signed URLs are issued after membership checks |
| Async work | Database-backed run records with a secret-protected worker endpoint and due-rule claim RPC | Keeps scheduled runs auditable, idempotent, and tenant-scoped; the hosting scheduler only needs to call one endpoint |
| AI | Server-only provider adapter, organization-scoped context retrieval, usage logging | Provider can change; tenant data and secrets stay behind server authorization |
| Integrations | Provider adapters; encrypted OAuth credentials referenced by secret manager | Tokens never belong in browser-readable tables or logs |
| Audit | Database triggers capture mutations to business-critical records | Central history independent of UI code paths |

## Data model

```mermaid
erDiagram
  ORGANIZATIONS ||--o{ ORG_MEMBERS : contains
  AUTH_USERS ||--o{ ORG_MEMBERS : joins
  ORGANIZATIONS ||--o{ CLIENTS : serves
  CLIENTS ||--o{ CONTACTS : has
  ORGANIZATIONS ||--o{ LEADS : tracks
  LEADS ||--o{ DEALS : qualifies
  CLIENTS ||--o{ PROJECTS : commissions
  PROJECTS ||--o{ TASKS : contains
  CLIENTS ||--o{ CONTENT_ITEMS : receives
  CLIENTS ||--o{ INVOICES : billed
  ORGANIZATIONS ||--o{ EXPENSES : incurs
  ORGANIZATIONS ||--o{ AUTOMATION_RULES : configures
  AUTOMATION_RULES ||--o{ AUTOMATION_RUNS : executes
  ORGANIZATIONS ||--o{ INTEGRATIONS : connects
  ORGANIZATIONS ||--o{ AUDIT_LOGS : records
```

Every tenant-owned foreign key is paired with `organization_id` where the referenced data is also tenant-owned. This prevents a row in one tenant from linking to another tenant's client, project, or rule. Money uses fixed precision decimal amounts and the organization defaults to INR; invoices snapshot currency.

## Request and security flow

1. A user authenticates with Supabase Auth; `profiles` stores display fields only.
2. `org_members` links that identity to one or more organizations and a base role.
3. The app resolves the active organization from the user's memberships. Every domain query includes that organization ID for clarity and index use.
4. PostgreSQL RLS independently checks active membership for reads and permission helper checks for writes. A forged organization ID therefore cannot cross tenants.
5. Organization creation runs through the `create_organization` database function, which atomically creates the tenant, owner membership, and administrator role.
6. Invitations are created by an authorized server action and accepted only when the authenticated user's email matches the invitation. The service-role key is server-only; callbacks never trust a caller-supplied identity.
7. Audited mutations emit an audit row. Audit data is read-only to authenticated client roles.

Authentication sessions use the Supabase Auth JWT through `@supabase/ssr` cookies. The server validates the authenticated user with `auth.getUser()` before protected actions; PostgreSQL RLS checks the JWT subject and active organization membership for data access. Do not copy access tokens into local storage, create a parallel JWT secret, or trust decoded-but-unverified claims. Registration is invite-only: founder/admin/authorized HR roles create the invitation, Supabase verifies the email link, and the invited user sets their own password on `/auth/complete-invitation`. The public `/register` page explains this flow but cannot create an account or choose a role.

`owner` and `admin` can manage all tenant data. `manager` can do normal workspace writes but cannot administer organization settings, finance, membership, or HR leave/attendance/payroll by default. Internal `member` is read-only unless an organization grants specific custom permissions such as `workspace.write`, KPI review, leave management, attendance visibility, regular-member invitations, or `tasks.self.update`. The assigned-task permission restricts task and comment rows to the member's own assignments and supports status changes and progress notes only. Department labels are organizational metadata, not a data boundary; the current permission model does not isolate every non-task record by department. A `client` identity is excluded from internal organization data until a separately scoped client portal policy exists.

## Domain modules

- **Sales:** leads, deals, pipeline stage/value/owner/next action; lead search, creation, stage changes, and organization-checked aggregates are in place. A won lead converts atomically to one client, an optional primary contact, and a won deal.
- **Clients:** tenant-scoped directory, client creation with an optional primary contact, contact records, monthly service value, health, and a first client 360 page for linked projects and receivables.
- **Delivery:** projects, tasks, status, priority, owner, due dates, blockers. Task assignees must be active internal members of the same organization; a database trigger enforces this invariant in addition to RLS. A narrow employee permission exposes only assigned tasks and allows status/progress-note updates through assignment-checked database policies and a security-definer function.
- **Content:** calendar entries with channel, format, review state, and publish schedule.
- **Finance:** itemized invoices, receivables, expenses, append-only payments, refunds, credit notes, currency-aware balances, and cash reporting; no payment card data. Provider webhooks and reconciliation remain future work.
- **Team and HR:** auth identities, profiles, memberships, custom roles, department labels, workload, KPI goals/scorecards, private performance check-ins, leave requests/HR approvals/balances, daily attendance and correction review, effective-dated employee compensation, and monthly payroll drafts/approval. Attendance employees read their own history; team access requires `hr.attendance.manage`. Employees read only their own compensation and finalized pay statements; salary, allowance, bonus, payroll draft and run controls require the separate `hr.payroll.manage` permission. Payroll staff submit effective-dated compensation proposals; a different payroll-authorized reviewer must approve or reject before the history is changed. The organization owner retains a direct founder override. Monthly drafts snapshot approved compensation effective on period start, allow human-reviewed bonus/additions/deductions, require approval before statements are published, and record external payment completion without transferring funds. Pay amounts are omitted from audit events. Statutory calculations, bank disbursement, and provider integrations remain unimplemented as detailed in [the people operations roadmap](people-operations-roadmap.md). HR-granted invitations use `hr.people.invite`; manager/admin invitations remain owner/admin-only. New-user invites use Supabase Auth email delivery and a server-only service key; membership activates only when the authenticated identity matches the invitation email. Membership role/status edits, leave decisions, attendance and compensation changes are audited; owner transfer remains separate.

Custom roles can currently grant `workspace.write`, `sales.manage_own`, `content.manage_own`, `tasks.self.update`, `finance.manage`, `team.performance.manage`, `hr.leave.manage`, `hr.attendance.manage`, `hr.payroll.manage`, `hr.documents.manage`, and `hr.people.invite`. `content.manage_own` permits editing assigned production drafts and manager-requested revisions, then submitting them for review; assignment, scheduling, client/project links, approvals, and publishing remain manager-controlled. Organization settings, manager/admin invitations, role editing, and access administration require an owner or admin base role. This prevents a custom role from granting itself organization-administration capability.
- **Founder dashboard:** authenticated workspace data uses organization-scoped counts, finance aggregates, receivables aging, cash-flow trends, and recent audit activity. The public root route and standalone concept are illustrative previews; they do not prove that a Supabase-backed customer workspace is configured.
- **AI:** server-only Responses API adapter, organization-scoped workspace snapshots, private member-owned conversations and drafts, token usage logging, and a per-member 10 requests/minute limit. Provider requests disable response storage. AI can prepare a structured task draft; an authenticated user edits and explicitly confirms it before a security-definer transaction revalidates organization permission, project, assignee, draft ownership, and expiry, creates the task, and writes audit events. Optional per-request cost estimates use operator-configured token prices. Organization owners/admins may set a monthly USD cap; a service-role-only reservation ledger serializes pre-request reservations per organization and reconciles estimates against returned token usage. The cap starts when enabled and rolls over monthly in UTC. The estimate depends on current model prices and a conservative character-to-token approximation, so it is a cost guardrail rather than invoice-grade accounting; earlier unpriced usage is not retroactively counted.
- **Automation:** task rules can run manually, hourly/daily/weekly, or when a lead is created. A database trigger enqueues tenant-scoped lead events; a shared external scheduler calls a bearer-secret-protected endpoint; a Postgres worker claims due schedules and event runs with `SKIP LOCKED`, advances next-run times, and records idempotent run/attempt/task results in one transaction. Failed attempts are retained and re-queued until the configured attempt limit is reached. Other event/webhook triggers remain future work.
- **Integrations:** tenant-scoped provider registry in the DB; connected states are not client-writable. Slack OAuth uses signed, short-lived state and an AES-256-GCM encrypted credential vault. Tokens are decrypted only on the server, refreshed when Slack token rotation is enabled, and never returned to a browser. The current Slack action sends a message to a channel where the bot is already a member. Other providers remain registry-only. Email, WhatsApp Business, and CRM connectors are planned as separate provider adapters with consent, webhook verification, idempotency, retries, and tenant-isolated credentials; there is no universal connector.
- **Automation scope:** the first supported action is atomic task creation. External event/webhook triggers and general-purpose job execution remain future work.

## Important safeguards

- Never ship a service-role key, OAuth refresh token, or AI provider key to the browser. Keep `OPENAI_API_KEY` and `OPENAI_MODEL` on the server.
- Keep `SLACK_CLIENT_SECRET`, `OAUTH_STATE_SECRET`, and `INTEGRATION_ENCRYPTION_KEY_BASE64` server-only. Back up the encryption key securely; losing it makes stored provider credentials unreadable.
- Do not rely on hidden navigation or client-side role checks for authorization.
- Enable RLS and grants for every new API-exposed table. Review views/functions for RLS bypass behavior.
- Validate imported/webhook input at the server boundary and make event handlers idempotent.
- Keep `AUTOMATION_WORKER_SECRET` server-only and rotate it if a scheduler credential is exposed.
- Keep audit rows append-only and avoid storing secrets or unnecessarily sensitive personal information in change payloads.
- Use organization ID in cache keys, background-job payloads, storage paths, and AI retrieval filters.
- Organization managers can request an audited tenant JSON export. Provider credentials, private member AI history, Auth credentials, internal AI cost rows, and file contents are excluded. Tenant deletion, backups, and retention rules still need definition before onboarding external tenants.
- Workspace managers can update the organization display/legal name and IANA timezone/default currency through a permission-checked RPC. Currency changes affect labels for leads, deals, and project budgets because those amount columns do not store a currency; invoices and expenses retain their explicit currencies. No existing amounts are converted.

## Finance ledger behavior

Invoice payments, refunds, and credit notes are append-only ledger entries. Database triggers lock the invoice/payment while checking remaining payable or refundable balances, reject overpayments and currency mismatches, and recalculate invoice balances/status. Direct clients cannot edit calculated balances or delete issued invoice history. Finance summaries group by currency and use the organization's timezone for month and due-date boundaries. Reports show cash received, refunds, expenses, net cash by month, and receivables aging without combining currencies. Tax-region rules and payment-provider reconciliation remain future work.

## References

- [Next.js App Router](https://nextjs.org/docs/app)
- [Supabase SSR authentication](https://supabase.com/docs/guides/auth/server-side)
- [Supabase Row Level Security](https://supabase.com/docs/guides/database/postgres/row-level-security)
- [Supabase Next.js quickstart](https://supabase.com/docs/guides/getting-started/quickstarts/nextjs)
- [OpenAI Responses API reference](https://developers.openai.com/api/reference/cli/resources/responses/methods/create)
