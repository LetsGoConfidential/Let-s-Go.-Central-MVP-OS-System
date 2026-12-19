# Production release checklist

## Configuration

Deploy the Next.js application with Node.js and set the environment variables in the hosting provider's secret store. Use the same Supabase project for Auth, Data API and Storage. Never publish the service-role key, database URI, encryption keys or worker secrets.

- Set `NEXT_PUBLIC_SITE_URL` to the canonical HTTPS application origin.
- Set `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` and the server-only `SUPABASE_SERVICE_ROLE_KEY`.
- Generate independent random secrets of at least 32 characters for `AUTOMATION_WORKER_SECRET` and `HEALTHCHECK_SECRET`.
- Set `EMPLOYEE_BANK_DETAILS_ENCRYPTION_KEY` to the canonical base64 encoding of 32 random bytes. Back it up securely. Changing it requires a planned re-encryption of existing bank records.
- Configure optional provider credentials only for enabled integrations. For task email, configure Resend and a verified sender.

## Supabase and authentication

1. Review and apply the committed migrations to the intended Supabase project. Verify migration history and run the database isolation tests in CI.
2. Configure the Auth site URL and allowed callback URLs for the deployed origin. Configure a production SMTP provider and verify invitation, confirmation and password-reset delivery.
3. Verify founder and employee sign-in, role-specific navigation, cross-tenant access denial and sign-out using dedicated test accounts.
4. Verify private file access and payroll/bank permissions with test records. Review Supabase security and performance advisors.

## Monitoring

- `GET /api/health` checks application liveness.
- `GET /api/health/ready` requires `Authorization: Bearer <HEALTHCHECK_SECRET>`. It returns 200 when required configuration and a read-only Supabase query succeed, 503 when not ready, and 401 without the secret. The response contains check names and booleans only.
- Configure an external monitor for both endpoints. Store the bearer secret in the monitor's secret store. Readiness does not verify email delivery, role isolation, payroll correctness or external integrations.
- After deployment, set `DEPLOYMENT_URL` and `HEALTHCHECK_SECRET` in the process environment and run `node scripts/check-deployment.mjs`. The command checks liveness, anonymous denial and authenticated readiness without printing secrets.
- Schedule the authenticated automation worker and alert on failures. Verify a test notification reaches the intended recipient.

## Release gate

Run application checks, browser tests and database tests on the release commit. Perform a deployed sign-in and role-isolation smoke test, verify invoice and attendance workflows, and record results. Confirm backup retention and perform a restore drill in an isolated environment. Establish alert ownership and rollback procedures before opening production access.

## Hosted security review

The hosted migration ledger contained all 87 repository migration names and versions at the latest review. Management API migrations can receive a different timestamp, so align the local filename with the hosted version after application. Version parity alone does not establish SQL equivalence.

Supabase security advisors reported 80 authenticated security-definer function warnings, five RLS-enabled tables without policies, and disabled [leaked-password protection](https://supabase.com/docs/guides/auth/password-security#password-strength-and-leaked-password-protection). The hosted catalog showed zero anonymous-executable public security-definer functions and zero without a fixed search path. These checks do not prove the correctness of every function's authorization logic. Review each callable function's permissions and tenant-isolation tests before release. RLS tables without policies may intentionally be private. Enable leaked-password protection in Auth settings when available for the project.

The server permission helper was aligned with the caller-bound helper's manager restrictions. A synthetic manager fixture was checked against both helpers for eight permission keys in a hosted transaction and rolled back. Hosted pgTAP is unavailable, so the full pgTAP suite still requires the isolated CI database.
