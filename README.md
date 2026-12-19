# Let’s Go Central

See the [production release checklist](docs/production-readiness.md) for deployment, monitoring, Supabase and verification requirements.

Let’s Go Central is an agency operating system for sales, client management, project delivery, content, team capacity, and finance. Let’s Go Digitals is the first tenant and the product’s proving ground.

## Stack

- Next.js 16 App Router and TypeScript for the web application
- Supabase Auth, database, and private file storage as the product data services
- Supabase Row Level Security (RLS) as the tenant isolation boundary
- Supabase Storage for client and project files
- Provider adapters for AI, automation, and external integrations

## Get started

1. Install Node.js 20.9 or newer and a Docker-compatible runtime for local Supabase services.
2. Run `pnpm install`.
3. Copy `.env.example` to `.env.local` and add the Supabase project URL and publishable key.
4. Run `pnpm exec supabase start` for local services.
5. Run `pnpm exec supabase db reset` to apply all migrations and insert the Let’s Go Digitals starter tenant.
6. Run `pnpm dev` and open `http://localhost:3000`. The root route opens the standalone login screen; the Figma-inspired UI preview is available at `/preview`. If Supabase values are missing, the login page stays in setup mode and disables sign-in instead of throwing a server error.

### Local role demo logins

After starting local Supabase and resetting the database, copy the **local** API URL and `service_role` key shown by `pnpm exec supabase status` into `.env.local` as `NEXT_PUBLIC_SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY`. Then run `pnpm demo:seed`. The seeder refuses non-local Supabase hosts and creates these accounts in the seeded Let’s Go Digitals workspace:

| Login ID | Demo view |
| --- | --- |
| `founder@letsgo-demo.test` | Founder / owner, full workspace and finance access |
| `hr@letsgo-demo.test` | HR, attendance, leave, people invitations, KPI/performance |
| `sales@letsgo-demo.test` | Sales workspace access, no finance permission |
| `manager@letsgo-demo.test` | Manager workspace access, no owner-only finance or HR permissions |
| `production@letsgo-demo.test` | Production workspace access, no finance permission |
| `employee@letsgo-demo.test` | Employee, own assigned tasks and progress notes only |

All six local accounts use password `CentralDemo!2026`. Sign in at `http://localhost:3000/login`. These are synthetic local fixtures, not deployable customer credentials. Do not copy them into hosted Supabase. The employee can change the status and add progress notes only on tasks assigned to them; they cannot edit task details, reassign work, manage finance, or access HR controls. Department labels still do not isolate all records from other members of the same organization.

Run `pnpm preflight` to check required environment values, migration ordering, Node.js, and the project-installed Supabase CLI. It reports variable names and setup status only; it never prints secret values. Docker is only needed for the local stack and local pgTAP tests. Slack and AI values remain optional unless you enable those integrations.

### Connect this checkout to the hosted Supabase project

The project URL and publishable key are safe for the browser, but they cannot apply database migrations. Add the private database connection URI for that same Supabase project from **Supabase Dashboard → Connect → Direct connection** to the ignored `.env.local` file as `SUPABASE_DB_URL`. Supabase manages the underlying database; this connection endpoint does not create a second database service. Use the session pooler URI if the network cannot reach the direct IPv6 endpoint. Keep the URI server-side and do not paste it into chat or commit it.

The repository includes the official Supabase CLI. Run `pnpm db:push:remote` to preview pending migrations. The command checks that the database URI belongs to the configured Supabase project and prints only migration output, not the URI. To apply migrations after reviewing the preview, run `pnpm db:push:remote -- --apply`. This applies migrations only; it does not run the development seed. Docker is not needed to push to a hosted database. For local migrations and pgTAP tests, install a Docker-compatible runtime and use `pnpm exec supabase start` followed by `pnpm db:test`.

To run the Supabase row-level-security checks locally, start the disposable local Supabase stack and run `pnpm db:test`. GitHub Actions runs the database migrations, seed, and pgTAP suite on pushes to `main` and pull requests targeting `main`; this test stack is isolated and stores no customer data.

After applying migrations locally, refresh the checked-in database type snapshot with `pnpm db:types`. This command uses the Supabase CLI and the local database schema; run it after each schema change and review the generated diff before committing.

The root route (`/`) is the standalone login entry point, and authenticated requests to `/login` redirect into the workspace. Protected deep links retain their destination through sign-in. The Figma-inspired illustrative UI is at `/preview`; its Attendance & Payroll entry opens the protected people workspace after authentication. After configuring Supabase and linking the founder account to the seeded tenant (or creating a workspace through `/workspace` onboarding), the dashboard shows live organization-scoped counts and audit activity. The workspace picker only lists active memberships. Never expose a service-role key in the browser.

To send team invitations and password reset links, configure `SUPABASE_SERVICE_ROLE_KEY` as a server-only environment variable, set `NEXT_PUBLIC_SITE_URL` to the app's public origin, allow `/auth/callback` in Supabase Auth redirect URLs, and configure Auth email delivery. Existing Supabase accounts can be added directly to the organization by an authorized administrator. New accounts accept the emailed invitation before their membership becomes active. The login page sends password reset links with a non-enumerating response; the authenticated reset page requires at least 12 characters.

Account creation is invite-only. A founder/admin or an HR role with the invitation permission assigns the role and department; the invited teammate verifies the email link and sets their password. `/register` explains this approved flow and does not allow public self-registration. Supabase Auth issues and verifies the signed JWT session, refreshed through the Supabase SSR cookie adapter. The app does not mint a separate JWT or store bearer tokens in browser local storage. Production password-reset links use `NEXT_PUBLIC_SITE_URL`; set this to the canonical HTTPS app origin and allow the callback URL in Supabase Auth.

To connect Slack, create a Slack app, enable OAuth, and register `{NEXT_PUBLIC_SITE_URL}/auth/integrations/slack/callback` as its redirect URL. Add `SLACK_CLIENT_ID`, `SLACK_CLIENT_SECRET`, `OAUTH_STATE_SECRET`, and `INTEGRATION_ENCRYPTION_KEY_BASE64` to the server environment; generate the latter two as independent secrets (for example, with Node's `crypto.randomBytes(32)`, base64-encoding the encryption key). Never put these values in a `NEXT_PUBLIC_` variable or commit real secrets. The app requests `chat:write`; invite its bot user to a channel, then use that channel's ID in the integration card to send a message. If Slack token rotation is enabled, rotated credentials are saved back to the encrypted server-side vault.

To use the AI Command Center, configure server-only `OPENAI_API_KEY` and `OPENAI_MODEL` values for a model available to your API project. The assistant receives a limited snapshot of the active organization and recent workflow records. Finance totals are added only for members with `finance.manage`. It can prepare an editable task proposal, but a workspace member must explicitly confirm the task before the database transaction creates it; the confirmed write is audited. Conversation replies and token counts are stored in the workspace, while OpenAI response storage is disabled for requests. Each member can make up to 10 AI requests per minute. Set `OPENAI_INPUT_USD_PER_1M_TOKENS` and `OPENAI_OUTPUT_USD_PER_1M_TOKENS` to current prices for the configured model to show estimated request costs and enable an organization budget cap. Organization owners/admins can set the monthly USD cap in the AI Command Center; each request reserves an estimated amount first and records token-based cost afterward. A cap starts when enabled and resets at the next UTC month boundary; earlier unpriced usage is not retroactively counted. This is a conservative estimate, not a billing reconciliation: keep model prices current, and reconcile against provider invoices before using it for billing decisions.

Scheduled automations and queued new-lead events use the shared worker endpoint `POST /api/automation/worker`. Set a server-only `AUTOMATION_WORKER_SECRET` with at least 32 characters, then configure your hosting scheduler to send `Authorization: Bearer <secret>` at least every 15 minutes. The worker processes up to 20 due jobs per call; schedule rules can run hourly, daily, or weekly. New-lead rules queue one task per enabled rule and lead, with `{{company_name}}` available in the task title and description. Failed attempts are retained and re-queued until the run's maximum attempt count, then left failed for review. Manual task runs do not depend on the scheduler.

Task assignment emails use the same worker and Supabase queue. Configure server-only `RESEND_API_KEY` and `RESEND_FROM_EMAIL` with a verified Resend sender; employees can manage their own notification preference on the Tasks page. Until both provider values are set, the worker reports email delivery as skipped and leaves queued messages untouched. The outbox stores recipient and task snapshots in this project's Supabase database and retries provider failures up to five times; message requests use an idempotency key to prevent duplicate sends when the worker retries.

Task due times in these messages use the organization’s configured timezone. If that timezone cannot be loaded or is invalid, the message labels the time in UTC. `pnpm preflight` reports partial email configuration.

Task date forms interpret the selected day as 23:59 in the workspace timezone. Task lists, details, and notification emails show that workspace’s local date; the stored timestamp remains an absolute instant.

To link the first founder account to the seeded Let’s Go Digitals workspace, create the account through Supabase Auth, then run this once in the Supabase SQL editor with that account's UUID (from Authentication → Users):

```sql
insert into public.org_members (organization_id, user_id, role, status, joined_at)
select id, 'PASTE_AUTH_USER_UUID_HERE'::uuid, 'owner', 'active', now()
from public.organizations where slug = 'lets-go-digitals'
on conflict (organization_id, user_id) do update set role = 'owner', status = 'active', joined_at = now();
```

Organization owners and admins can download a tenant-scoped JSON export from **Workspace → Audit history → Export workspace data**. Export requests are audited. Provider credentials, private member AI conversations/drafts, Auth credentials, internal AI cost ledger rows, and file contents are excluded; file metadata and integration connection metadata are included. The current synchronous download limits are 25,000 rows and 25 MB.

Organization owners and admins can edit the workspace name, legal name, IANA timezone, and default currency from **Team → Workspace settings**. Changes are audited. Timezone changes affect date/time displays and date-based planning. Leads, deals, and project budgets do not store individual currency codes, so changing the organization currency changes the labels shown for those existing amounts; no amounts are converted. Invoices and expenses keep their own currency. Supported currencies are AED, AUD, CAD, CHF, CNY, EUR, GBP, INR, JPY, NZD, SGD, and USD.

## Project map

- `app/` — app shell and founder dashboard
- `lib/` — Supabase clients and domain helpers
- `supabase/migrations/` — database schema, RLS, roles, and audit foundation
- `supabase/seed.sql` — first tenant and safe demo records
- `docs/architecture.md` — architecture decisions and system boundaries
- `docs/implementation-plan.md` — phased delivery plan and acceptance criteria
- `docs/product-walkthrough.md` — how to start the app and navigate the product screens step by step
- `docs/product-review-guide.md` — implemented route/status map and a structured way to review mismatches
- `docs/ui-ux-direction.md` — shared visual and interaction principles for the UI refresh
- `docs/central-product-roadmap.md` — sequence and page-specific field/form review plan for each product segment

## Tenant rule

Every customer-owned record has an `organization_id`. Every exposed table has RLS enabled. Requests are authorized through the signed-in user's organization membership and database permissions; the UI is never the security boundary.
