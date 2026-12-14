begin;

select plan(506);

select ok(not exists (
  select 1
  from pg_catalog.pg_proc p
  join pg_catalog.pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public' and p.prosecdef
    and has_function_privilege('anon', p.oid, 'EXECUTE')
), 'No public SECURITY DEFINER function is executable by anonymous users');
select ok(not exists (
  select 1
  from pg_catalog.pg_proc p
  join pg_catalog.pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public' and p.prosecdef
    and (p.proconfig is null or not exists (
      select 1 from unnest(p.proconfig) setting where setting like 'search_path=%'
    ))
), 'Every public SECURITY DEFINER function pins its search_path');
select ok(not exists (
  select 1
  from pg_catalog.pg_proc p
  join pg_catalog.pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public' and p.prosecdef
    and has_function_privilege('authenticated', p.oid, 'EXECUTE')
    and position('auth.uid()' in lower(pg_catalog.pg_get_functiondef(p.oid))) = 0
), 'Every authenticated-callable public SECURITY DEFINER function checks the caller identity');

select ok(not has_function_privilege('anon', 'public.handle_new_auth_user()', 'EXECUTE'),
  'Anonymous users cannot invoke the auth profile trigger function');
select ok(not (select prosecdef from pg_catalog.pg_proc where oid = 'public.attendance_month_summary(uuid,date)'::regprocedure),
  'Monthly attendance aggregation runs with caller privileges so RLS remains active');
select ok(not has_function_privilege('anon', 'public.attendance_month_summary(uuid,date)', 'EXECUTE'),
  'Anonymous users cannot call monthly attendance aggregation');
select ok(has_function_privilege('authenticated', 'public.attendance_month_summary(uuid,date)', 'EXECUTE'),
  'Signed-in members can request monthly attendance visible under RLS');
select ok(not has_function_privilege('authenticated', 'public.handle_new_auth_user()', 'EXECUTE'),
  'Signed-in users cannot invoke the auth profile trigger function');
select ok(not has_function_privilege('anon', 'public.validate_content_owner_membership()', 'EXECUTE'),
  'Anonymous users cannot invoke the content owner trigger function');
select ok(not has_function_privilege('authenticated', 'public.validate_content_owner_membership()', 'EXECUTE'),
  'Signed-in users cannot invoke the content owner trigger function');
select ok(not has_function_privilege('anon', 'public.write_audit_log()', 'EXECUTE'),
  'Anonymous users cannot invoke the audit trigger function');
select ok(not has_function_privilege('authenticated', 'public.write_audit_log()', 'EXECUTE'),
  'Signed-in users cannot invoke the audit trigger function');
select ok(not has_function_privilege('anon', 'public.process_automation_jobs(integer)', 'EXECUTE'),
  'Anonymous users cannot run the automation worker');
select ok(not has_function_privilege('authenticated', 'public.process_automation_jobs(integer)', 'EXECUTE'),
  'Signed-in users cannot run the automation worker');
select ok(has_function_privilege('service_role', 'public.process_automation_jobs(integer)', 'EXECUTE'),
  'The trusted service role can run the automation worker');
select ok(not exists (
  select 1 from pg_catalog.pg_constraint
  where conrelid = 'public.automation_runs'::regclass and conname = 'automation_runs_org_id_unique'
), 'Automation runs keeps the composite unique key referenced by its foreign keys without a duplicate');
select ok(not exists (
  select 1 from pg_catalog.pg_constraint
  where conrelid = 'public.integrations'::regclass and conname = 'integrations_org_id_unique'
), 'Integrations keeps the composite unique key referenced by its foreign keys without a duplicate');
select ok(not exists (
  select 1 from pg_catalog.pg_policies
  where schemaname = 'public' and tablename = any(array[
    'clients','contacts','content_items','deals','expenses','finance_document_templates','invoice_items',
    'leads','org_members','organizations','projects','quotation_items','quotations','role_assignments','roles','tasks'
  ]) and cmd = 'ALL'
), 'Read/write separation avoids permissive ALL policies on workspace tables');
select ok(not exists (
  select tablename, cmd from pg_catalog.pg_policies
  where schemaname = 'public' and tablename = any(array[
    'clients','contacts','content_items','deals','expenses','finance_document_templates','invoice_items',
    'leads','organizations','projects','quotation_items','quotations','role_assignments','roles','tasks'
  ]) and 'authenticated' = any(roles) and permissive = 'PERMISSIVE'
  group by tablename, cmd having count(*) > 1
), 'Workspace reads and writes have one permissive policy per command');
select ok((
  select count(*) = 1
    and bool_or(policyname = 'org_members_write_update')
    and bool_or(position('has_org_permission' in qual) > 0)
    and bool_or(position('auth.uid' in qual) > 0)
    and bool_or(position('has_org_permission' in with_check) > 0)
    and bool_or(position('auth.uid' in with_check) > 0)
  from pg_catalog.pg_policies
  where schemaname = 'public' and tablename = 'org_members' and cmd = 'UPDATE'
    and 'authenticated' = any(roles) and permissive = 'PERMISSIVE'
), 'Membership updates use one policy for management and guarded self-service preferences');
select ok(position('has_org_permission' in pg_get_functiondef('public.run_task_automation(uuid,uuid,text)'::regprocedure)) > 0,
  'Manual automation runs enforce workspace permission in the exposed RPC');
select ok(position('has_org_permission' in pg_get_functiondef('public.retry_automation_run(uuid,uuid,text)'::regprocedure)) > 0,
  'Automation retries enforce workspace permission in the exposed RPC');

insert into auth.users (
  id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
) values
  ('10000000-0000-4000-8000-000000000001', 'authenticated', 'authenticated', 'rls-owner@example.test', '', now(), '{}', '{}', now(), now()),
  ('10000000-0000-4000-8000-000000000002', 'authenticated', 'authenticated', 'rls-member@example.test', '', now(), '{}', '{}', now(), now()),
  ('10000000-0000-4000-8000-000000000003', 'authenticated', 'authenticated', 'rls-manager@example.test', '', now(), '{}', '{}', now(), now()),
  ('10000000-0000-4000-8000-000000000004', 'authenticated', 'authenticated', 'rls-tenant-b-member@example.test', '', now(), '{}', '{}', now(), now()),
  ('10000000-0000-4000-8000-000000000005', 'authenticated', 'authenticated', 'rls-employee@example.test', '', now(), '{}', '{}', now(), now()),
  ('10000000-0000-4000-8000-000000000006', 'authenticated', 'authenticated', 'rls-sales@example.test', '', now(), '{}', '{}', now(), now());

insert into public.organizations (id, name, slug)
values
  ('20000000-0000-4000-8000-000000000001', 'RLS Test Tenant A', 'rls-test-tenant-a'),
  ('20000000-0000-4000-8000-000000000002', 'RLS Test Tenant B', 'rls-test-tenant-b');

insert into public.org_members (organization_id, user_id, role, status, joined_at)
values
  ('20000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000001', 'owner', 'active', now()),
  ('20000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000002', 'member', 'active', now()),
  ('20000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000003', 'manager', 'active', now()),
  ('20000000-0000-4000-8000-000000000002', '10000000-0000-4000-8000-000000000004', 'owner', 'active', now()),
  ('20000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000005', 'member', 'active', now()),
  ('20000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000006', 'member', 'active', now());

update public.org_members set department = 'Sales'
where organization_id = '20000000-0000-4000-8000-000000000001' and user_id = '10000000-0000-4000-8000-000000000006';
update public.org_members set department = 'Production'
where organization_id = '20000000-0000-4000-8000-000000000001' and user_id = '10000000-0000-4000-8000-000000000005';

insert into public.roles (id, organization_id, name, permissions)
values ('21000000-0000-4000-8000-000000000006', '20000000-0000-4000-8000-000000000001', 'RLS Sales representative', '{"sales.manage_own":true}');

insert into public.role_assignments (organization_id, user_id, role_id)
values ('20000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000006', '21000000-0000-4000-8000-000000000006');

insert into public.leave_requests (organization_id, member_id, leave_type, start_date, end_date, reason)
values ('20000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000002', 'Annual', '2026-12-10', '2026-12-11', 'RLS private leave fixture');

insert into public.org_invitations (organization_id, email, user_id, role, status, invited_by)
values
  ('20000000-0000-4000-8000-000000000001', 'rls-invite-a@example.test', '10000000-0000-4000-8000-000000000004', 'member', 'pending', '10000000-0000-4000-8000-000000000001'),
  ('20000000-0000-4000-8000-000000000002', 'rls-invite-b@example.test', '10000000-0000-4000-8000-000000000002', 'member', 'pending', '10000000-0000-4000-8000-000000000004');

insert into public.employee_kpi_goals (organization_id, member_id, metric_key, title, target, unit, period_start, period_end, created_by, updated_by)
values
  ('20000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000002', 'tasks_completed', 'RLS Tenant A monthly tasks', 10, 'count', '2026-11-01', '2026-11-30', '10000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000001'),
  ('20000000-0000-4000-8000-000000000002', '10000000-0000-4000-8000-000000000004', 'tasks_completed', 'RLS Tenant B monthly tasks', 5, 'count', '2026-11-01', '2026-11-30', '10000000-0000-4000-8000-000000000004', '10000000-0000-4000-8000-000000000004');

insert into public.clients (id, organization_id, name)
values
  ('40000000-0000-4000-8000-000000000001', '20000000-0000-4000-8000-000000000001', 'RLS fixture tenant A'),
  ('40000000-0000-4000-8000-000000000002', '20000000-0000-4000-8000-000000000002', 'RLS fixture tenant B');

insert into public.contacts (organization_id, client_id, first_name, last_name)
values
  ('20000000-0000-4000-8000-000000000001', '40000000-0000-4000-8000-000000000001', 'Asha', 'Tenant A'),
  ('20000000-0000-4000-8000-000000000002', '40000000-0000-4000-8000-000000000002', 'Bina', 'Tenant B');

insert into public.invoices (organization_id, client_id, invoice_number, currency, subtotal)
values ('20000000-0000-4000-8000-000000000002', '40000000-0000-4000-8000-000000000002', 'RLS-INVOICE-TENANT-B', 'INR', 1000);

insert into public.expenses (organization_id, description, category, amount, currency)
values ('20000000-0000-4000-8000-000000000002', 'RLS expense tenant B', 'test', 25, 'INR');
insert into public.expenses (organization_id, description, category, amount, currency)
values ('20000000-0000-4000-8000-000000000001', 'RLS edit fixture expense', 'original', 25, 'INR');

insert into public.projects (id, organization_id, client_id, name)
values
  ('50000000-0000-4000-8000-000000000001', '20000000-0000-4000-8000-000000000001', '40000000-0000-4000-8000-000000000001', 'RLS fixture project A'),
  ('50000000-0000-4000-8000-000000000002', '20000000-0000-4000-8000-000000000002', '40000000-0000-4000-8000-000000000002', 'RLS fixture project B');

insert into public.tasks (id, organization_id, project_id, title)
values ('51000000-0000-4000-8000-000000000001', '20000000-0000-4000-8000-000000000001', '50000000-0000-4000-8000-000000000001', 'RLS fixture task A');

update public.tasks set assignee_id = '10000000-0000-4000-8000-000000000002'
where id = '51000000-0000-4000-8000-000000000001';

insert into public.tasks (id, organization_id, project_id, assignee_id, title)
values ('51000000-0000-4000-8000-000000000003', '20000000-0000-4000-8000-000000000001', '50000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000001', 'RLS fixture owner task');

insert into public.task_comments (organization_id, task_id, author_id, body)
values ('20000000-0000-4000-8000-000000000001', '51000000-0000-4000-8000-000000000003', '10000000-0000-4000-8000-000000000001', 'RLS owner task private note');

insert into public.content_items (organization_id, client_id, project_id, title, owner_id)
values
  ('20000000-0000-4000-8000-000000000001', '40000000-0000-4000-8000-000000000001', '50000000-0000-4000-8000-000000000001', 'RLS fixture content A', '10000000-0000-4000-8000-000000000001'),
  ('20000000-0000-4000-8000-000000000002', '40000000-0000-4000-8000-000000000002', '50000000-0000-4000-8000-000000000002', 'RLS fixture content B', '10000000-0000-4000-8000-000000000004'),
  ('20000000-0000-4000-8000-000000000001', '40000000-0000-4000-8000-000000000001', '50000000-0000-4000-8000-000000000001', 'RLS production assigned content A', '10000000-0000-4000-8000-000000000005');

insert into public.content_reviews (organization_id, content_item_id, reviewer_id, decision, feedback)
select c.organization_id, c.id, '10000000-0000-4000-8000-000000000001'::uuid, 'comment', 'RLS content review for content owner'
from public.content_items c where c.title = 'RLS fixture content A'
union all
select c.organization_id, c.id, '10000000-0000-4000-8000-000000000003'::uuid, 'comment', 'RLS content review for production owner'
from public.content_items c where c.title = 'RLS production assigned content A';

insert into public.tasks (id, organization_id, project_id, title)
values ('51000000-0000-4000-8000-000000000002', '20000000-0000-4000-8000-000000000002', '50000000-0000-4000-8000-000000000002', 'RLS fixture task B');

insert into public.task_comments (organization_id, task_id, author_id, body)
select '20000000-0000-4000-8000-000000000002', t.id, '10000000-0000-4000-8000-000000000004', 'RLS task comment tenant B'
from public.tasks t where t.organization_id = '20000000-0000-4000-8000-000000000002' and t.title = 'RLS fixture task B';

insert into public.leads (id, organization_id, company_name, contact_name, email, stage, estimated_value)
values
  ('30000000-0000-4000-8000-000000000001', '20000000-0000-4000-8000-000000000001', 'RLS fixture converted lead', 'Meera Shah', 'meera@example.test', 'won', 25000),
  ('30000000-0000-4000-8000-000000000002', '20000000-0000-4000-8000-000000000002', 'RLS fixture tenant B lead', 'Ravi Tenant', 'ravi@example.test', 'qualified', 10000);

insert into public.leads (id, organization_id, company_name, stage, estimated_value, owner_id)
values ('30000000-0000-4000-8000-000000000003', '20000000-0000-4000-8000-000000000001', 'RLS fixture owned employee lead', 'qualified', 12000, '10000000-0000-4000-8000-000000000002');

insert into public.deals (organization_id, lead_id, client_id, name, stage, value)
values ('20000000-0000-4000-8000-000000000002', '30000000-0000-4000-8000-000000000002', '40000000-0000-4000-8000-000000000002', 'RLS fixture tenant B deal', 'qualified', 10000);

insert into public.organization_files (organization_id, storage_path, original_filename, mime_type, size_bytes, uploaded_by)
values ('20000000-0000-4000-8000-000000000002', '20000000-0000-4000-8000-000000000002/RLS-file.pdf', 'RLS-file.pdf', 'application/pdf', 10, '10000000-0000-4000-8000-000000000004');

insert into storage.objects (bucket_id, name)
values ('tenant-files', '20000000-0000-4000-8000-000000000002/RLS-storage-object.pdf');

insert into public.integrations (id, organization_id, provider, display_name, status)
values ('73000000-0000-4000-8000-000000000002', '20000000-0000-4000-8000-000000000002', 'slack', 'RLS Tenant B Slack', 'disconnected');

insert into public.integrations (id, organization_id, provider, display_name, status, external_account_id, secret_reference, scopes)
values ('73000000-0000-4000-8000-000000000001', '20000000-0000-4000-8000-000000000001', 'slack', 'RLS Tenant A Slack', 'connected', 'T-RLS-A', 'vault://integration_secrets/76000000-0000-4000-8000-000000000001', '{chat:write}');
insert into public.integration_secrets (id, organization_id, integration_id, encrypted_credentials)
values ('76000000-0000-4000-8000-000000000001', '20000000-0000-4000-8000-000000000001', '73000000-0000-4000-8000-000000000001', repeat('A', 64));

insert into public.automation_rules (id, organization_id, name, trigger_type, created_by)
values ('74000000-0000-4000-8000-000000000002', '20000000-0000-4000-8000-000000000002', 'RLS Tenant B rule', 'manual', '10000000-0000-4000-8000-000000000004');

insert into public.automation_runs (id, organization_id, rule_id, status, trigger_payload)
values ('75000000-0000-4000-8000-000000000002', '20000000-0000-4000-8000-000000000002', '74000000-0000-4000-8000-000000000002', 'succeeded', '{"fixture":true}');

insert into public.automation_run_attempts (organization_id, run_id, attempt_number, idempotency_key, actor_id, status, result)
values ('20000000-0000-4000-8000-000000000002', '75000000-0000-4000-8000-000000000002', 1, 'RLS-AUTO-ATTEMPT-TENANT-B', '10000000-0000-4000-8000-000000000004', 'succeeded', '{"fixture":true}');

insert into public.ai_conversations (id, organization_id, user_id, title)
values
  ('61000000-0000-4000-8000-000000000001', '20000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000001', 'RLS AI owner private'),
  ('61000000-0000-4000-8000-000000000002', '20000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000002', 'RLS AI member private'),
  ('61000000-0000-4000-8000-000000000003', '20000000-0000-4000-8000-000000000002', '10000000-0000-4000-8000-000000000004', 'RLS AI tenant B private');

insert into public.ai_messages (organization_id, conversation_id, role, content)
values
  ('20000000-0000-4000-8000-000000000001', '61000000-0000-4000-8000-000000000001', 'user', 'RLS AI owner message'),
  ('20000000-0000-4000-8000-000000000001', '61000000-0000-4000-8000-000000000002', 'user', 'RLS AI member message'),
  ('20000000-0000-4000-8000-000000000002', '61000000-0000-4000-8000-000000000003', 'user', 'RLS AI tenant B message');

insert into public.ai_action_drafts (id, organization_id, user_id, title, priority)
values ('62000000-0000-4000-8000-000000000001', '20000000-0000-4000-8000-000000000002', '10000000-0000-4000-8000-000000000004', 'RLS AI tenant B draft', 'medium');

insert into public.team_performance_reviews (
  organization_id, member_id, author_id, updated_by, period_start,
  delivery_score, communication_score, ownership_score, client_care_score, manager_notes
)
values (
  '20000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000002',
  '10000000-0000-4000-8000-000000000003', '10000000-0000-4000-8000-000000000003', '2026-11-01',
  4, 4, 5, 4, 'RLS private manager note'
);

insert into public.attendance_days (organization_id, member_id, work_date, checked_in_at, checked_out_at)
select '20000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000003',
  (now() at time zone o.timezone)::date, now() - interval '8 hours', now() - interval '1 hour'
from public.organizations o where o.id = '20000000-0000-4000-8000-000000000001';

set local role authenticated;
set local request.jwt.claim.sub = '10000000-0000-4000-8000-000000000004';

select throws_ok(
  $$select public.run_task_automation(
    '20000000-0000-4000-8000-000000000001',
    '74000000-0000-4000-8000-000000000002',
    'RLS-AUTO-CROSS-TENANT-RUN-0001'
  )$$,
  'P0001', 'Workspace permission required',
  'Tenant B owner cannot run a task automation in Tenant A'
);
select throws_ok(
  $$select public.retry_automation_run(
    '20000000-0000-4000-8000-000000000001',
    '75000000-0000-4000-8000-000000000002',
    'RLS-AUTO-CROSS-TENANT-RETRY-001'
  )$$,
  'P0001', 'Workspace permission required',
  'Tenant B owner cannot retry an automation run in Tenant A'
);

select public.submit_content_review(
  '20000000-0000-4000-8000-000000000002',
  (select id from public.content_items where organization_id = '20000000-0000-4000-8000-000000000002' and title = 'RLS fixture content B'),
  'comment', 'RLS content review tenant B'
);

insert into public.invoice_items (organization_id, invoice_id, description, quantity, unit_price)
select i.organization_id, i.id, 'RLS item tenant B', 1, 1000
from public.invoices i where i.organization_id = '20000000-0000-4000-8000-000000000002'
  and i.invoice_number = 'RLS-INVOICE-TENANT-B';

update public.invoices set status = 'sent'
where organization_id = '20000000-0000-4000-8000-000000000002'
  and invoice_number = 'RLS-INVOICE-TENANT-B';

insert into public.invoice_payments (organization_id, invoice_id, amount, currency, method, recorded_by)
select i.organization_id, i.id, 300, 'INR', 'bank_transfer', '10000000-0000-4000-8000-000000000004'
from public.invoices i where i.organization_id = '20000000-0000-4000-8000-000000000002'
  and i.invoice_number = 'RLS-INVOICE-TENANT-B';

select public.create_invoice_credit(
  '20000000-0000-4000-8000-000000000002',
  (select id from public.invoices where organization_id = '20000000-0000-4000-8000-000000000002' and invoice_number = 'RLS-INVOICE-TENANT-B'),
  'RLS-CREDIT-TENANT-B', 100, 'Tenant B isolation fixture', '10000000-0000-4000-8000-000000000004'
);

select public.create_invoice_refund(
  '20000000-0000-4000-8000-000000000002',
  (select id from public.invoices where organization_id = '20000000-0000-4000-8000-000000000002' and invoice_number = 'RLS-INVOICE-TENANT-B'),
  (select id from public.invoice_payments where organization_id = '20000000-0000-4000-8000-000000000002'
    and invoice_id = (select id from public.invoices where organization_id = '20000000-0000-4000-8000-000000000002' and invoice_number = 'RLS-INVOICE-TENANT-B')),
  50, 'Tenant B isolation fixture', '10000000-0000-4000-8000-000000000004'
);

select results_eq(
  $$select manager_notes::text from public.team_performance_reviews where member_id = '10000000-0000-4000-8000-000000000002'$$,
  $$select null::text where false$$,
  'Tenant B owner cannot read a Tenant A performance review'
);

select results_eq(
  $$select email::text from public.org_invitations where email = 'rls-invite-b@example.test'$$,
  $$values ('rls-invite-b@example.test'::text)$$,
  'Tenant B owner can read their pending invitation'
);

select results_eq(
  $$select title::text from public.employee_kpi_goals where member_id = '10000000-0000-4000-8000-000000000004'$$,
  $$values ('RLS Tenant B monthly tasks'::text)$$,
  'Tenant B owner can read their employee KPI goal'
);

select results_eq(
  $$select body::text from public.task_comments where body = 'RLS task comment tenant B'$$,
  $$values ('RLS task comment tenant B'::text)$$,
  'Tenant B owner can read their own task comment'
);

select results_eq(
  $$select feedback::text from public.content_reviews where feedback = 'RLS content review tenant B'$$,
  $$values ('RLS content review tenant B'::text)$$,
  'Tenant B owner can read their content review'
);

set local request.jwt.claim.sub = '10000000-0000-4000-8000-000000000005';
select results_eq(
  $$select title::text from public.content_items where title like 'RLS %content A' order by title$$,
  $$values ('RLS production assigned content A'::text)$$,
  'Production member can read content assigned to their account'
);
select results_eq(
  $$select feedback::text from public.content_reviews where feedback = 'RLS content review for production owner'$$,
  $$values ('RLS content review for production owner'::text)$$,
  'Production member can read review notes for assigned content'
);
select results_eq(
  $$select title::text from public.content_items where title = 'RLS fixture content A'$$,
  $$select null::text where false$$,
  'Production member cannot read an unassigned coworker content brief'
);
select results_eq(
  $$select feedback::text from public.content_reviews where feedback = 'RLS content review for content owner'$$,
  $$select null::text where false$$,
  'Production member cannot read review notes for unassigned coworker content'
);
set local request.jwt.claim.sub = '10000000-0000-4000-8000-000000000003';
select results_eq(
  $$select title::text from public.content_items where title like 'RLS %content A' order by title$$,
  $$values ('RLS fixture content A'::text), ('RLS production assigned content A'::text)$$,
  'Workspace manager can review content assigned across the production team'
);
set local request.jwt.claim.sub = '10000000-0000-4000-8000-000000000004';

select results_eq(
  $$select name::text from storage.objects where bucket_id = 'tenant-files' and name = '20000000-0000-4000-8000-000000000002/RLS-storage-object.pdf'$$,
  $$values ('20000000-0000-4000-8000-000000000002/RLS-storage-object.pdf'::text)$$,
  'Tenant B owner can read their private storage object'
);

select results_eq(
  $$select
      (select count(*)::bigint from public.organization_files where original_filename = 'RLS-file.pdf'),
      (select count(*)::bigint from public.integrations where id = '73000000-0000-4000-8000-000000000002'),
      (select count(*)::bigint from public.automation_runs where id = '75000000-0000-4000-8000-000000000002'),
      (select count(*)::bigint from public.automation_run_attempts where idempotency_key = 'RLS-AUTO-ATTEMPT-TENANT-B')$$,
  $$values (1::bigint, 1::bigint, 1::bigint, 1::bigint)$$,
  'Tenant B owner can read their file, integration, and automation run history'
);

set local request.jwt.claim.sub = '10000000-0000-4000-8000-000000000001';

select results_eq(
  $$update public.expenses set description = 'Updated fixture expense', category = 'production', amount = 40, currency = 'INR', spent_on = current_date where description = 'RLS edit fixture expense' returning description::text, category::text, amount::numeric$$,
  $$values ('Updated fixture expense'::text, 'production'::text, 40::numeric)$$,
  'Finance owner can edit an expense record'
);
set local request.jwt.claim.sub = '10000000-0000-4000-8000-000000000005';
select results_eq(
  $$with changed as (update public.expenses set description = 'Unauthorized employee edit' where description = 'Updated fixture expense' returning id) select count(*)::integer from changed$$,
  $$values (0::integer)$$,
  'Employee cannot edit an expense without finance.manage'
);
set local request.jwt.claim.sub = '10000000-0000-4000-8000-000000000001';

select results_eq(
  $$select manager_notes::text from public.team_performance_reviews where member_id = '10000000-0000-4000-8000-000000000002'$$,
  $$values ('RLS private manager note'::text)$$,
  'Tenant A owner can read the private performance review'
);

select results_eq(
  $$select name::text from public.clients where name like 'RLS fixture%' order by name$$,
  $$values ('RLS fixture tenant A'::text)$$,
  'Tenant A owner can read only Tenant A clients'
);

select results_eq(
  $$select first_name::text from public.contacts where last_name like 'Tenant %' order by first_name$$,
  $$values ('Asha'::text)$$,
  'Tenant A owner can read only Tenant A contacts'
);

select results_eq(
  $$select company_name::text from public.leads where company_name like 'RLS fixture%' order by company_name$$,
  $$values ('RLS fixture converted lead'::text), ('RLS fixture owned employee lead'::text)$$,
  'Tenant A owner can read all leads in Tenant A'
);

select results_eq(
  $$select name::text from public.deals where name like 'RLS fixture%' order by name$$,
  $$select null::text where false$$,
  'Tenant A owner cannot read Tenant B deals'
);

select results_eq(
  $$select invoice_number::text from public.invoices where invoice_number = 'RLS-INVOICE-TENANT-B'$$,
  $$select null::text where false$$,
  'Tenant A owner cannot read Tenant B invoices'
);

select results_eq(
  $$select email::text from public.org_invitations where email = 'rls-invite-a@example.test'$$,
  $$values ('rls-invite-a@example.test'::text)$$,
  'Tenant A owner can read their pending invitation'
);

select results_eq(
  $$select email::text from public.org_invitations where email = 'rls-invite-b@example.test'$$,
  $$select null::text where false$$,
  'Tenant A owner cannot read a Tenant B invitation'
);

select results_eq(
  $$select title::text from public.employee_kpi_goals where title like 'RLS Tenant % monthly tasks' order by title$$,
  $$values ('RLS Tenant A monthly tasks'::text)$$,
  'Tenant A owner cannot read Tenant B employee KPI goals'
);

select results_eq(
  $$select description::text from public.expenses where description = 'RLS expense tenant B'$$,
  $$select null::text where false$$,
  'Tenant A owner cannot read Tenant B expenses'
);

select results_eq(
  $$select description::text from public.invoice_items where description = 'RLS item tenant B'$$,
  $$select null::text where false$$,
  'Tenant A owner cannot read Tenant B invoice items'
);

select results_eq(
  $$select amount::numeric from public.invoice_payments where organization_id = '20000000-0000-4000-8000-000000000002'$$,
  $$select null::numeric where false$$,
  'Tenant A owner cannot read Tenant B invoice payments'
);

select results_eq(
  $$select credit_number::text from public.invoice_credits where credit_number = 'RLS-CREDIT-TENANT-B'$$,
  $$select null::text where false$$,
  'Tenant A owner cannot read Tenant B invoice credits'
);

select results_eq(
  $$select amount::numeric from public.invoice_refunds where organization_id = '20000000-0000-4000-8000-000000000002'$$,
  $$select null::numeric where false$$,
  'Tenant A owner cannot read Tenant B invoice refunds'
);

select results_eq(
  $$select original_filename::text from public.organization_files where original_filename = 'RLS-file.pdf'$$,
  $$select null::text where false$$,
  'Tenant A owner cannot read Tenant B file metadata'
);

select results_eq(
  $$select name::text from storage.objects where bucket_id = 'tenant-files' and name = '20000000-0000-4000-8000-000000000002/RLS-storage-object.pdf'$$,
  $$select null::text where false$$,
  'Tenant A owner cannot read a Tenant B storage object'
);

select results_eq(
  $$insert into storage.objects (bucket_id, name) values ('tenant-files', '20000000-0000-4000-8000-000000000001/RLS-owner-upload.pdf') returning name::text$$,
  $$values ('20000000-0000-4000-8000-000000000001/RLS-owner-upload.pdf'::text)$$,
  'Tenant A owner can upload into their own private storage folder'
);

select throws_ok(
  $$insert into storage.objects (bucket_id, name) values ('tenant-files', '20000000-0000-4000-8000-000000000002/RLS-forged-object.pdf') returning name$$,
  '42501', null,
  'Tenant A owner cannot upload a file into Tenant B storage'
);

select results_eq(
  $$select display_name::text from public.integrations where id = '73000000-0000-4000-8000-000000000002'$$,
  $$select null::text where false$$,
  'Tenant A owner cannot read Tenant B integrations'
);

select results_eq(
  $$select name::text from public.automation_rules where id = '74000000-0000-4000-8000-000000000002'$$,
  $$select null::text where false$$,
  'Tenant A owner cannot read Tenant B automation rules'
);

select results_eq(
  $$select status::text from public.automation_runs where id = '75000000-0000-4000-8000-000000000002'$$,
  $$select null::text where false$$,
  'Tenant A owner cannot read Tenant B automation runs'
);

select results_eq(
  $$select idempotency_key::text from public.automation_run_attempts where idempotency_key = 'RLS-AUTO-ATTEMPT-TENANT-B'$$,
  $$select null::text where false$$,
  'Tenant A owner cannot read Tenant B automation attempts'
);

select throws_ok(
  $$select encrypted_credentials from public.integration_secrets$$,
  '42501', null,
  'Authenticated users cannot read the service-role credential vault'
);

select results_eq(
  $$select name::text from public.projects where name = 'RLS fixture project B'$$,
  $$select null::text where false$$,
  'Tenant A owner cannot read Tenant B projects'
);

select results_eq(
  $$select title::text from public.tasks where title = 'RLS fixture task B'$$,
  $$select null::text where false$$,
  'Tenant A owner cannot read Tenant B tasks'
);

select results_eq(
  $$select title::text from public.content_items where title = 'RLS fixture content B'$$,
  $$select null::text where false$$,
  'Tenant A owner cannot read Tenant B content items'
);

select results_eq(
  $$select body::text from public.task_comments where body = 'RLS task comment tenant B'$$,
  $$select null::text where false$$,
  'Tenant A owner cannot read Tenant B task comments'
);

select results_eq(
  $$select feedback::text from public.content_reviews where feedback = 'RLS content review tenant B'$$,
  $$select null::text where false$$,
  'Tenant A owner cannot read Tenant B content reviews'
);

select results_eq(
  $$select title::text from public.ai_conversations where id = '61000000-0000-4000-8000-000000000001'$$,
  $$values ('RLS AI owner private'::text)$$,
  'AI conversation owner can read their own history'
);

select results_eq(
  $$select title::text from public.ai_conversations where id = '61000000-0000-4000-8000-000000000002'$$,
  $$select null::text where false$$,
  'Tenant A owner cannot read a member private AI conversation'
);

select results_eq(
  $$select title::text from public.ai_conversations where id = '61000000-0000-4000-8000-000000000003'$$,
  $$select null::text where false$$,
  'Tenant A owner cannot read a Tenant B AI conversation'
);

select results_eq(
  $$select content::text from public.ai_messages where content = 'RLS AI tenant B message'$$,
  $$select null::text where false$$,
  'Tenant A owner cannot read a Tenant B AI message'
);

select results_eq(
  $$select title::text from public.ai_action_drafts where id = '62000000-0000-4000-8000-000000000001'$$,
  $$select null::text where false$$,
  'Tenant A owner cannot read a Tenant B AI action draft'
);

select throws_ok(
  $$insert into public.invoices (organization_id, client_id, invoice_number) values ('20000000-0000-4000-8000-000000000002', '40000000-0000-4000-8000-000000000002', 'RLS-INVOICE-FORGED') returning id$$,
  '42501', null,
  'Tenant A owner cannot create an invoice in Tenant B'
);

select throws_ok(
  $$insert into public.expenses (organization_id, description, category, amount) values ('20000000-0000-4000-8000-000000000002', 'RLS forged tenant B expense', 'test', 1) returning id$$,
  '42501', null,
  'Tenant A owner cannot create an expense in Tenant B'
);

select throws_ok(
  $$insert into public.clients (organization_id, name) values ('20000000-0000-4000-8000-000000000002', 'RLS fixture forged client') returning id$$,
  '42501', null,
  'Tenant A owner cannot insert a client into Tenant B'
);

select results_eq(
  $$update public.clients set name = 'RLS fixture changed across tenant' where organization_id = '20000000-0000-4000-8000-000000000002' and name = 'RLS fixture tenant B' returning id::text$$,
  $$select null::text where false$$,
  'Tenant A owner cannot update Tenant B clients'
);

select results_eq(
  $$insert into public.clients (organization_id, name) values ('20000000-0000-4000-8000-000000000001', 'RLS fixture owner-created') returning name::text$$,
  $$values ('RLS fixture owner-created'::text)$$,
  'Tenant A owner can create a client in Tenant A'
);

select results_eq(
  $$select name::text from public.organizations where name like 'RLS Test Tenant%' order by name$$,
  $$values ('RLS Test Tenant A'::text)$$,
  'Tenant A owner can read only Tenant A organization settings'
);

select results_eq(
  $$select id::text from public.profiles where id in ('10000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000004') order by id$$,
  $$values ('10000000-0000-4000-8000-000000000001'::text)$$,
  'Tenant A owner cannot read a Tenant B user profile'
);

select results_eq(
  $$select user_id::text from public.org_members where user_id in ('10000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000004') order by user_id$$,
  $$values ('10000000-0000-4000-8000-000000000001'::text)$$,
  'Tenant A owner cannot read Tenant B membership records'
);

select results_eq(
  $$select entity_id::text from public.audit_logs where entity_type = 'clients' and entity_id in ('40000000-0000-4000-8000-000000000001', '40000000-0000-4000-8000-000000000002') order by entity_id$$,
  $$values ('40000000-0000-4000-8000-000000000001'::text)$$,
  'Tenant A owner can read audit history only for Tenant A clients'
);

set local request.jwt.claim.sub = '10000000-0000-4000-8000-000000000002';
select results_eq(
  $$select entity_id::text from public.audit_logs where entity_type = 'clients' and entity_id = '40000000-0000-4000-8000-000000000001'$$,
  $$select null::text where false$$,
  'Regular organization member cannot read sensitive audit history'
);
set local request.jwt.claim.sub = '10000000-0000-4000-8000-000000000001';

select throws_ok(
  $$insert into public.audit_logs (organization_id, action, entity_type) values ('20000000-0000-4000-8000-000000000001', 'forged', 'clients') returning id$$,
  '42501', null,
  'Authenticated users cannot write audit records directly'
);

select results_eq(
  $$update public.organizations set name = 'RLS fixture changed across tenant' where slug = 'rls-test-tenant-b' returning id::text$$,
  $$select null::text where false$$,
  'Tenant A owner cannot update Tenant B organization settings'
);

select public.convert_won_lead_to_client(
  '20000000-0000-4000-8000-000000000001',
  '30000000-0000-4000-8000-000000000001'
);

select results_eq(
  $$select
      (select count(*)::bigint from public.clients c where c.id = l.converted_client_id),
      (select count(*)::bigint from public.contacts c where c.organization_id = l.organization_id and c.client_id = l.converted_client_id and c.first_name = 'Meera' and c.last_name = 'Shah' and c.is_primary),
      (select count(*)::bigint from public.deals d where d.organization_id = l.organization_id and d.lead_id = l.id and d.client_id = l.converted_client_id and d.stage = 'won' and d.value = 25000)
    from public.leads l where l.id = '30000000-0000-4000-8000-000000000001'$$,
  $$values (1::bigint, 1::bigint, 1::bigint)$$,
  'Won lead conversion creates its client, primary contact, and won deal together'
);

select is(
  public.convert_won_lead_to_client(
    '20000000-0000-4000-8000-000000000001',
    '30000000-0000-4000-8000-000000000001'
  )::text,
  (select converted_client_id::text from public.leads where id = '30000000-0000-4000-8000-000000000001'),
  'Repeated won lead conversion returns the existing client'
);

select results_eq(
  $$select
      (select count(*)::bigint from public.clients where organization_id = l.organization_id and name = l.company_name),
      (select count(*)::bigint from public.deals where organization_id = l.organization_id and lead_id = l.id)
    from public.leads l where l.id = '30000000-0000-4000-8000-000000000001'$$,
  $$values (1::bigint, 1::bigint)$$,
  'Repeated conversion does not duplicate client or deal records'
);

set local request.jwt.claim.sub = '10000000-0000-4000-8000-000000000002';

select throws_ok(
  $$select * from public.report_summary('20000000-0000-4000-8000-000000000001', 90)$$,
  '42501', 'Workspace reporting permission required',
  'Read-only employees cannot call organization-wide reporting summaries'
);

select throws_ok(
  $$select * from public.report_team_workload('20000000-0000-4000-8000-000000000001')$$,
  '42501', 'Workspace reporting permission required',
  'Read-only employees cannot call team workload reporting'
);

select results_eq(
  $$select title::text from public.employee_kpi_goals where member_id = '10000000-0000-4000-8000-000000000002'$$,
  $$values ('RLS Tenant A monthly tasks'::text)$$,
  'Employee can read their own KPI goal'
);

select throws_ok(
  $$insert into public.employee_kpi_goals (organization_id, member_id, metric_key, title, target, unit, period_start, period_end) values ('20000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000002', 'tasks_completed', 'RLS member-created goal', 20, 'count', '2026-12-01', '2026-12-31') returning id$$,
  '42501', null,
  'Employee cannot set their own KPI target'
);

select throws_ok(
  $$select public.revoke_org_invitation('20000000-0000-4000-8000-000000000001', (select id from public.org_invitations where email = 'rls-invite-a@example.test'))$$,
  '42501', 'Not authorized to manage organization invitations',
  'Read-only member cannot revoke a pending invitation'
);

select results_eq(
  $$select email::text from public.org_invitations where email = 'rls-invite-a@example.test'$$,
  $$select null::text where false$$,
  'Read-only member cannot read pending invitations'
);

select results_eq(
  $$select manager_notes::text from public.team_performance_reviews where member_id = '10000000-0000-4000-8000-000000000002'$$,
  $$select null::text where false$$,
  'Read-only member cannot read private performance review notes'
);

select results_eq(
  $$select body::text from public.task_comments where body = 'RLS task comment tenant B'$$,
  $$select null::text where false$$,
  'Tenant A member cannot read a Tenant B task comment'
);

select results_eq(
  $$select feedback::text from public.content_reviews where feedback = 'RLS content review tenant B'$$,
  $$select null::text where false$$,
  'Tenant A member cannot read a Tenant B content review'
);

select results_eq(
  $$select name::text from storage.objects where bucket_id = 'tenant-files' and name = '20000000-0000-4000-8000-000000000002/RLS-storage-object.pdf'$$,
  $$select null::text where false$$,
  'Tenant A member cannot read a Tenant B storage object'
);

select results_eq(
  $$select
      (select count(*)::bigint from public.organization_files where original_filename = 'RLS-file.pdf'),
      (select count(*)::bigint from public.integrations where id = '73000000-0000-4000-8000-000000000002'),
      (select count(*)::bigint from public.automation_rules where id = '74000000-0000-4000-8000-000000000002'),
      (select count(*)::bigint from public.automation_runs where id = '75000000-0000-4000-8000-000000000002'),
      (select count(*)::bigint from public.automation_run_attempts where idempotency_key = 'RLS-AUTO-ATTEMPT-TENANT-B')$$,
  $$values (0::bigint, 0::bigint, 0::bigint, 0::bigint, 0::bigint)$$,
  'Tenant A member cannot read Tenant B files, integrations, or automation history'
);

select results_eq(
  $$select title::text from public.ai_conversations where id = '61000000-0000-4000-8000-000000000002'$$,
  $$values ('RLS AI member private'::text)$$,
  'AI member can read their own private conversation'
);

select results_eq(
  $$select content::text from public.ai_messages where conversation_id = '61000000-0000-4000-8000-000000000002'$$,
  $$values ('RLS AI member message'::text)$$,
  'AI member can read messages in their private conversation'
);

select results_eq(
  $$select title::text from public.ai_conversations where id = '61000000-0000-4000-8000-000000000001'$$,
  $$select null::text where false$$,
  'AI member cannot read the owner private conversation'
);

select results_eq(
  $$select content::text from public.ai_messages where content = 'RLS AI tenant B message'$$,
  $$select null::text where false$$,
  'AI member cannot read a Tenant B message'
);

select throws_ok(
  $$insert into public.clients (organization_id, name) values ('20000000-0000-4000-8000-000000000001', 'RLS fixture member-write') returning id$$,
  '42501', null,
  'Read-only member cannot create a client'
);

select throws_ok(
  $$insert into public.task_comments (organization_id, task_id, author_id, body) values ('20000000-0000-4000-8000-000000000001', '51000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000002', 'RLS unauthorized member comment') returning id$$,
  '42501', null,
  'Read-only member cannot add a task comment'
);

select results_eq(
  $$select name::text from public.clients where name like 'RLS fixture%' order by name$$,
  $$values ('RLS fixture converted lead'::text), ('RLS fixture owner-created'::text), ('RLS fixture tenant A'::text)$$,
  'Read-only member can read their tenant and still cannot see Tenant B'
);

select results_eq(
  $$select company_name::text from public.leads where company_name like 'RLS fixture%' order by company_name$$,
  $$values ('RLS fixture owned employee lead'::text)$$,
  'Read-only member can read only owned leads inside Tenant A'
);

select throws_ok(
  $$select * from public.sales_summary('20000000-0000-4000-8000-000000000001')$$,
  '42501', 'Workspace permission required',
  'Read-only member cannot read organization-wide sales summary'
);
select results_eq(
  $$select * from public.sales_my_summary('20000000-0000-4000-8000-000000000001')$$,
  $$values (1::bigint, 12000::numeric, 0::bigint)$$,
  'Read-only member sales summary aggregates only their own lead records'
);

set local request.jwt.claim.sub = '10000000-0000-4000-8000-000000000001';
select set_config('test.sales_role_id', public.save_custom_role(
  '20000000-0000-4000-8000-000000000001',
  'RLS Sales permission editor check',
  '{"sales.manage_own":true}'::jsonb
)::text, true);
set local role postgres;
select results_eq(
  $$select permissions->>'sales.manage_own' from public.roles where id = current_setting('test.sales_role_id')::uuid$$,
  $$values ('true'::text)$$,
  'Owner can grant assigned-lead access in the custom role editor'
);
set local role authenticated;
set local request.jwt.claim.sub = '10000000-0000-4000-8000-000000000006';
select results_eq(
  $$insert into public.leads (id, organization_id, company_name, stage, owner_id, next_action, next_action_at) values ('30000000-0000-4000-8000-000000000004', '20000000-0000-4000-8000-000000000001', 'RLS sales-owned lead', 'new', '10000000-0000-4000-8000-000000000006', 'Send the tailored proposal', '2026-12-03T03:30:00Z') returning company_name::text$$,
  $$values ('RLS sales-owned lead'::text)$$,
  'Sales role can create a lead assigned to itself'
);
select results_eq(
  $$select company_name::text from public.leads where company_name like 'RLS sales-%' order by company_name$$,
  $$values ('RLS sales-owned lead'::text)$$,
  'Sales role can read its own lead'
);
select results_eq(
  $$update public.leads set stage = 'qualified' where id = '30000000-0000-4000-8000-000000000004' returning stage::text$$,
  $$values ('qualified'::text)$$,
  'Sales role can update its own lead stage'
);
select results_eq(
  $$with changed as (update public.leads set stage = 'lost' where id = '30000000-0000-4000-8000-000000000003' returning id) select count(*)::integer from changed$$,
  $$values (0::integer)$$,
  'Sales role cannot update a coworker-owned lead'
);
select throws_ok(
  $$update public.leads set owner_id = '10000000-0000-4000-8000-000000000001' where id = '30000000-0000-4000-8000-000000000004'$$,
  '42501', null,
  'Sales role cannot reassign lead ownership directly'
);

set local request.jwt.claim.sub = '10000000-0000-4000-8000-000000000001';
select set_config('test.content_role_id', public.save_custom_role(
  '20000000-0000-4000-8000-000000000001',
  'RLS Production contributor',
  '{"content.manage_own":true}'::jsonb
)::text, true);
set local role postgres;
select results_eq(
  $$select permissions->>'content.manage_own' from public.roles where id = current_setting('test.content_role_id')::uuid$$,
  $$values ('true'::text)$$,
  'Owner can grant assigned-content editing in the custom role editor'
);
insert into public.role_assignments (organization_id, user_id, role_id)
values ('20000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000005', current_setting('test.content_role_id')::uuid);
select set_config('test.content_coworker_item_id', (select id::text from public.content_items where title = 'RLS fixture content A'), true);
set local role authenticated;
set local request.jwt.claim.sub = '10000000-0000-4000-8000-000000000005';
select is(
  public.can_manage_content_assets('20000000-0000-4000-8000-000000000001', (select id from public.content_items where title = 'RLS production assigned content A')),
  true,
  'Assigned production contributor can manage draft media'
);
select lives_ok(
  $$insert into public.content_item_assets (id, organization_id, content_item_id, storage_path, original_filename, mime_type, size_bytes, uploaded_by)
    select '79000000-0000-4000-8000-000000000001', item.organization_id, item.id,
      item.organization_id::text || '/' || item.id::text || '/creative-preview.png',
      'creative-preview.png', 'image/png', 512, '10000000-0000-4000-8000-000000000005'
    from public.content_items item where item.title = 'RLS production assigned content A' returning id$$,
  'Assigned production contributor can attach a media file to their draft'
);
select results_eq(
  $$insert into storage.objects (bucket_id, name) values ('content-assets', (select storage_path from public.content_item_assets where id = '79000000-0000-4000-8000-000000000001')) returning name::text$$,
  $$select storage_path::text from public.content_item_assets where id = '79000000-0000-4000-8000-000000000001'$$,
  'Private storage accepts an asset only after its tenant-scoped metadata exists'
);
select set_config('test.content_asset_path', (select storage_path from public.content_item_assets where id = '79000000-0000-4000-8000-000000000001'), true);
select set_config('test.content_asset_id', '79000000-0000-4000-8000-000000000001', true);
select results_eq(
  $$select name::text from storage.objects where bucket_id = 'content-assets' and name = current_setting('test.content_asset_path')$$,
  $$values (current_setting('test.content_asset_path'))$$,
  'Assigned production owner can read the private storage object'
);
select throws_ok(
  $$insert into public.content_item_assets (organization_id, content_item_id, storage_path, original_filename, mime_type, size_bytes, uploaded_by)
    values ('20000000-0000-4000-8000-000000000001', current_setting('test.content_coworker_item_id')::uuid,
      '20000000-0000-4000-8000-000000000001/' || current_setting('test.content_coworker_item_id') || '/coworker.png',
      'coworker.png', 'image/png', 512, '10000000-0000-4000-8000-000000000005') returning id$$,
  '42501', null,
  'Production contributor cannot attach media to a coworker content item'
);
select lives_ok(
  $$select public.update_assigned_content('20000000-0000-4000-8000-000000000001', (select id from public.content_items where title = 'RLS production assigned content A'), 'Production copy updated', 'video', 'Instagram', 'Approved caption draft', false)$$,
  'Production contributor can edit copy on their assigned draft'
);
select results_eq(
  $$select title::text, status::text from public.content_items where title = 'Production copy updated'$$,
  $$values ('Production copy updated'::text, 'draft'::text)$$,
  'Assigned content edit preserves draft state before review submission'
);
select throws_ok(
  $$select public.update_assigned_content('20000000-0000-4000-8000-000000000001', (select id from public.content_items where title = 'RLS fixture content A'), 'Coworker copy edit', 'post', 'Instagram', 'Not allowed', false)$$,
  '42501', 'Assigned content item not found',
  'Production contributor cannot edit a coworker content item'
);
select lives_ok(
  $$select public.update_assigned_content('20000000-0000-4000-8000-000000000001', (select id from public.content_items where title = 'Production copy updated'), 'Production copy ready for review', 'video', 'Instagram', 'Final caption draft', true)$$,
  'Production contributor can submit their assigned draft for review'
);
select results_eq(
  $$select status::text from public.content_items where title = 'Production copy ready for review'$$,
  $$values ('review'::text)$$,
  'Submitting assigned content moves it into the review queue'
);
select results_eq(
  $$select feedback::text from public.content_reviews where content_item_id = (select id from public.content_items where title = 'Production copy ready for review') and feedback = 'Submitted for manager review.'$$,
  $$values ('Submitted for manager review.'::text)$$,
  'Content submission records an auditable handoff for the reviewer'
);
select throws_ok(
  $$select public.update_assigned_content('20000000-0000-4000-8000-000000000001', (select id from public.content_items where title = 'Production copy ready for review'), 'Unauthorized second edit', 'video', 'Instagram', 'Blocked', false)$$,
  '22023', 'A reviewer must request changes before this content can be edited',
  'Submitted content stays locked until a reviewer requests changes'
);
select throws_ok(
  $$insert into public.content_item_assets (organization_id, content_item_id, storage_path, original_filename, mime_type, size_bytes, uploaded_by)
    select item.organization_id, item.id, item.organization_id::text || '/' || item.id::text || '/locked.png',
      'locked.png', 'image/png', 512, '10000000-0000-4000-8000-000000000005'
    from public.content_items item where item.title = 'Production copy ready for review' returning id$$,
  '42501', null,
  'Assigned content cannot add media while awaiting a review decision'
);
select results_eq(
  $$select count(*)::bigint from public.content_item_assets where id = '79000000-0000-4000-8000-000000000001'$$,
  $$values (1::bigint)$$,
  'Production owner can still read media on their assigned content after submission'
);
select results_eq(
  $$delete from public.content_item_assets where id = current_setting('test.content_asset_id')::uuid returning id::text$$,
  $$select null::text where false$$,
  'Assigned production owner cannot remove media metadata while review is pending'
);

set local request.jwt.claim.sub = '10000000-0000-4000-8000-000000000002';
select results_eq(
  $$select count(*)::bigint from public.content_item_assets where id = '79000000-0000-4000-8000-000000000001'$$,
  $$values (0::bigint)$$,
  'Other same-tenant members cannot read media linked to assigned production content'
);
select results_eq(
  $$select name::text from storage.objects where bucket_id = 'content-assets' and name = current_setting('test.content_asset_path')$$,
  $$select null::text where false$$,
  'Other same-tenant members cannot read the private storage object'
);
select results_eq(
  $$delete from public.content_item_assets where id = current_setting('test.content_asset_id')::uuid returning id::text$$,
  $$select null::text where false$$,
  'Other same-tenant members cannot remove the private media metadata'
);
set local request.jwt.claim.sub = '10000000-0000-4000-8000-000000000004';
select results_eq(
  $$select count(*)::bigint from public.content_item_assets where id = '79000000-0000-4000-8000-000000000001'$$,
  $$values (0::bigint)$$,
  'Other tenants cannot read media linked to a content item'
);
select results_eq(
  $$select name::text from storage.objects where bucket_id = 'content-assets' and name = current_setting('test.content_asset_path')$$,
  $$select null::text where false$$,
  'Other tenants cannot read the private storage object'
);
set local request.jwt.claim.sub = '10000000-0000-4000-8000-000000000002';
select results_eq(
  $$select id::text from public.profiles where id in ('10000000-0000-4000-8000-000000000002', '10000000-0000-4000-8000-000000000004') order by id$$,
  $$values ('10000000-0000-4000-8000-000000000002'::text)$$,
  'Read-only member cannot read a Tenant B user profile'
);

select results_eq(
  $$select name::text from public.deals where name like 'RLS fixture%' order by name$$,
  $$select null::text where false$$,
  'Read-only member cannot read a deal owned by a coworker or another tenant'
);

select throws_ok(
  $$insert into public.leads (organization_id, company_name) values ('20000000-0000-4000-8000-000000000001', 'RLS fixture member lead') returning id$$,
  '42501', null,
  'Read-only member cannot create a lead'
);

select throws_ok(
  $$insert into public.contacts (organization_id, client_id, first_name) values ('20000000-0000-4000-8000-000000000001', '40000000-0000-4000-8000-000000000001', 'Member') returning id$$,
  '42501', null,
  'Read-only member cannot create a contact'
);

select throws_ok(
  $$insert into public.invoices (organization_id, client_id, invoice_number) values ('20000000-0000-4000-8000-000000000001', '40000000-0000-4000-8000-000000000001', 'RLS-INVOICE-MEMBER') returning id$$,
  '42501', null,
  'Read-only member cannot create an invoice in their tenant'
);

set local request.jwt.claim.sub = '10000000-0000-4000-8000-000000000001';

select results_eq(
  $$select
      (select count(*)::bigint from public.projects p where p.organization_id = '20000000-0000-4000-8000-000000000001' and p.name = 'RLS fixture project A' and p.client_id = '40000000-0000-4000-8000-000000000001'),
      (select count(*)::bigint from public.tasks t where t.organization_id = '20000000-0000-4000-8000-000000000001' and t.title = 'RLS fixture task A' and t.project_id = '50000000-0000-4000-8000-000000000001'),
      (select count(*)::bigint from public.content_items c where c.organization_id = '20000000-0000-4000-8000-000000000001' and c.title = 'RLS fixture content A' and c.client_id = '40000000-0000-4000-8000-000000000001' and c.project_id = '50000000-0000-4000-8000-000000000001')$$,
  $$values (1::bigint, 1::bigint, 1::bigint)$$,
  'Tenant A project, task, and content remain linked to Tenant A records'
);

select throws_ok(
  $$insert into public.projects (organization_id, client_id, name) values ('20000000-0000-4000-8000-000000000001', '40000000-0000-4000-8000-000000000002', 'RLS fixture cross-tenant project') returning id$$,
  '23503', null,
  'Project cannot link a client from another tenant'
);

select throws_ok(
  $$insert into public.tasks (organization_id, project_id, title) values ('20000000-0000-4000-8000-000000000001', '50000000-0000-4000-8000-000000000002', 'RLS fixture cross-tenant task') returning id$$,
  '23503', null,
  'Task cannot link a project from another tenant'
);

select throws_ok(
  $$insert into public.tasks (organization_id, project_id, client_id, title) values ('20000000-0000-4000-8000-000000000001', '50000000-0000-4000-8000-000000000001', '40000000-0000-4000-8000-000000000002', 'RLS fixture cross-tenant task client') returning id$$,
  '23503', null,
  'Task cannot link a client from another tenant'
);

select throws_ok(
  $$insert into public.tasks (organization_id, project_id, assignee_id, title) values ('20000000-0000-4000-8000-000000000001', '50000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000004', 'RLS fixture cross-tenant assignee') returning id$$,
  '23514', 'Task assignee must be an active internal member of the same organization',
  'Tenant A task cannot be assigned to an active member of Tenant B'
);

select throws_ok(
  $$insert into public.content_items (organization_id, client_id, project_id, title) values ('20000000-0000-4000-8000-000000000001', '40000000-0000-4000-8000-000000000002', '50000000-0000-4000-8000-000000000001', 'RLS fixture cross-tenant content') returning id$$,
  '23503', null,
  'Content cannot link a client from another tenant'
);

select throws_ok(
  $$insert into public.content_items (organization_id, client_id, project_id, title) values ('20000000-0000-4000-8000-000000000001', '40000000-0000-4000-8000-000000000001', '50000000-0000-4000-8000-000000000002', 'RLS fixture cross-tenant content project') returning id$$,
  '23503', null,
  'Content cannot link a project from another tenant'
);

select throws_ok(
  $$insert into public.content_items (organization_id, client_id, title, owner_id) values ('20000000-0000-4000-8000-000000000001', '40000000-0000-4000-8000-000000000001', 'RLS fixture cross-tenant content assignee', '10000000-0000-4000-8000-000000000004') returning id$$,
  '23514', 'Content owner must be an active member of the same organization',
  'Content cannot be assigned to a member from another tenant'
);

select throws_ok(
  $$insert into public.deals (organization_id, lead_id, client_id, name) values ('20000000-0000-4000-8000-000000000001', '30000000-0000-4000-8000-000000000002', '40000000-0000-4000-8000-000000000001', 'RLS fixture cross-tenant deal') returning id$$,
  '23503', null,
  'Deal cannot link a lead from another tenant'
);

set local request.jwt.claim.sub = '10000000-0000-4000-8000-000000000002';

select results_eq(
  $$update public.organizations set name = 'RLS fixture member update' where id = '20000000-0000-4000-8000-000000000001' returning id::text$$,
  $$select null::text where false$$,
  'Read-only member cannot update organization settings'
);

select results_eq(
  $$insert into public.leave_requests (organization_id, member_id, leave_type, start_date, end_date, reason) values ('20000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000002', 'Sick', '2026-12-12', '2026-12-12', 'Private reason') returning status::text$$,
  $$values ('pending'::text)$$,
  'Employee can create a pending leave request for themselves'
);

set local request.jwt.claim.sub = '10000000-0000-4000-8000-000000000003';

select lives_ok(
  $$select * from public.report_summary('20000000-0000-4000-8000-000000000001', 90)$$,
  'Workspace managers can call organization reporting summaries'
);

select lives_ok(
  $$select * from public.report_team_workload('20000000-0000-4000-8000-000000000001')$$,
  'Workspace managers can call team workload reporting'
);

select results_eq(
  $$select count(*)::bigint from public.leave_requests where organization_id = '20000000-0000-4000-8000-000000000001'$$,
  $$values (0::bigint)$$,
  'Manager without hr.leave.manage cannot read an employee leave request'
);

select throws_ok(
  $$select public.review_leave_request('20000000-0000-4000-8000-000000000001', (select id from public.leave_requests limit 1), 'approved')$$,
  '42501', 'Not authorized to review leave requests',
  'Manager without hr.leave.manage cannot approve a leave request'
);

select results_eq(
  $$select public.has_org_permission('20000000-0000-4000-8000-000000000001', 'hr.payroll.manage')$$,
  $$values (false)$$,
  'Manager role does not implicitly receive restricted payroll permission'
);

select results_eq(
  $$select title::text from public.employee_kpi_goals where member_id = '10000000-0000-4000-8000-000000000002'$$,
  $$values ('RLS Tenant A monthly tasks'::text)$$,
  'Authorized manager can read the employee KPI goal'
);

select throws_ok(
  $$select public.revoke_org_invitation('20000000-0000-4000-8000-000000000001', (select id from public.org_invitations where email = 'rls-invite-a@example.test'))$$,
  '42501', 'Not authorized to manage organization invitations',
  'Manager without organization.manage cannot revoke a pending invitation'
);

select results_eq(
  $$select email::text from public.org_invitations where email = 'rls-invite-a@example.test'$$,
  $$select null::text where false$$,
  'Manager without organization.manage cannot read pending invitations'
);

select results_eq(
  $$select manager_notes::text from public.team_performance_reviews where member_id = '10000000-0000-4000-8000-000000000002'$$,
  $$values ('RLS private manager note'::text)$$,
  'Authorized manager can read the private performance review'
);

select results_eq(
  $$select name::text from public.organizations where name like 'RLS Test Tenant%' order by name$$,
  $$values ('RLS Test Tenant A'::text)$$,
  'Manager can read only their own organization settings'
);

select results_eq(
  $$insert into public.clients (organization_id, name) values ('20000000-0000-4000-8000-000000000001', 'RLS fixture manager-created') returning name::text$$,
  $$values ('RLS fixture manager-created'::text)$$,
  'Manager can create workspace records in their organization'
);

select throws_ok(
  $$insert into public.expenses (organization_id, description, category, amount) values ('20000000-0000-4000-8000-000000000001', 'RLS fixture restricted expense', 'test', 1) returning id$$,
  '42501', null,
  'Manager without finance.manage cannot create expenses'
);

select throws_ok(
  $$insert into public.roles (organization_id, name) values ('20000000-0000-4000-8000-000000000001', 'RLS fixture manager role') returning id$$,
  '42501', null,
  'Manager without organization.manage cannot create a role'
);

select results_eq(
  $$select invoice_number::text from public.invoices where invoice_number = 'RLS-INVOICE-TENANT-B'$$,
  $$select null::text where false$$,
  'Manager cannot read Tenant B financial records'
);

select throws_ok(
  $$insert into public.invoices (organization_id, client_id, invoice_number) values ('20000000-0000-4000-8000-000000000001', '40000000-0000-4000-8000-000000000001', 'RLS-INVOICE-MANAGER') returning id$$,
  '42501', null,
  'Manager without finance.manage cannot create an invoice'
);

select throws_ok(
  $$select * from public.finance_summary('20000000-0000-4000-8000-000000000001')$$,
  '42501', 'Finance permission required',
  'Manager without finance.manage cannot read finance summary RPC'
);

select throws_ok(
  $$select * from public.finance_monthly_trend('20000000-0000-4000-8000-000000000001', 6)$$,
  '42501', 'Finance permission required',
  'Manager without finance.manage cannot read finance trend RPC'
);

select throws_ok(
  $$select * from public.receivables_aging('20000000-0000-4000-8000-000000000001')$$,
  '42501', 'Finance permission required',
  'Manager without finance.manage cannot read receivables aging RPC'
);

select results_eq(
  $$update public.organizations set name = 'RLS fixture manager update' where id = '20000000-0000-4000-8000-000000000001' returning id::text$$,
  $$select null::text where false$$,
  'Manager without organization.manage cannot update organization settings'
);

select results_eq(
  $$update public.org_members set status = 'suspended' where organization_id = '20000000-0000-4000-8000-000000000001' and user_id = '10000000-0000-4000-8000-000000000002' returning user_id::text$$,
  $$select null::text where false$$,
  'Manager without organization.manage cannot suspend a workspace member'
);

select throws_ok(
  $$select public.set_member_department('20000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000002', 'Sales')$$,
  '42501', 'Not authorized to manage organization departments',
  'Manager without organization.manage cannot assign employee departments'
);

set local request.jwt.claim.sub = '10000000-0000-4000-8000-000000000001';

select results_eq(
  $$select public.assign_custom_role('20000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000002', public.save_custom_role('20000000-0000-4000-8000-000000000001', 'RLS HR Specialist', '{"hr.leave.manage":true,"hr.people.invite":true,"hr.attendance.manage":true,"hr.payroll.manage":true,"hr.documents.manage":true,"tasks.self.update":true}'::jsonb))$$,
  $$values (true)$$,
  'Owner can create and assign an HR leave-review permission to a custom role'
);
select public.set_leave_balance('20000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000002', 2026, 'Annual', 1, 0);

set local request.jwt.claim.sub = '10000000-0000-4000-8000-000000000002';
select set_config('test.holiday_id', public.save_organization_holiday('20000000-0000-4000-8000-000000000001', '2026-12-25', 'Christmas')::text, true);
select isnt(current_setting('test.holiday_id'), '', 'HR can add an organization holiday through the audited RPC');

set local request.jwt.claim.sub = '10000000-0000-4000-8000-000000000005';
select results_eq(
  $$select count(*)::bigint from public.organization_holidays where organization_id = '20000000-0000-4000-8000-000000000001'$$,
  $$values (1::bigint)$$,
  'Employee can read active holidays for their own organization'
);

set local request.jwt.claim.sub = '10000000-0000-4000-8000-000000000004';
select results_eq(
  $$select count(*)::bigint from public.organization_holidays where organization_id = '20000000-0000-4000-8000-000000000001'$$,
  $$values (0::bigint)$$,
  'Different-tenant owner cannot read another organization holiday calendar'
);

set local request.jwt.claim.sub = '10000000-0000-4000-8000-000000000003';
select throws_ok(
  $$select public.save_organization_holiday('20000000-0000-4000-8000-000000000001', '2026-12-26', 'Boxing Day')$$,
  '42501', 'Not authorized to manage organization holidays',
  'Manager without hr.leave.manage cannot add a holiday through the privileged RPC'
);
select throws_ok(
  $$insert into public.organization_holidays (organization_id, holiday_date, title, created_by) values ('20000000-0000-4000-8000-000000000001', '2026-12-26', 'Boxing Day', '10000000-0000-4000-8000-000000000003')$$,
  '42501', null,
  'Manager cannot bypass the holiday permission through direct table writes'
);

set local request.jwt.claim.sub = '10000000-0000-4000-8000-000000000002';
insert into public.leave_requests (organization_id, member_id, leave_type, start_date, end_date, reason)
values ('20000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000002', 'Annual', '2026-12-25', '2026-12-25', 'RLS holiday leave fixture');

select is(
  public.has_org_permission('20000000-0000-4000-8000-000000000001', 'hr.people.invite'),
  true,
  'Explicit HR invite permission can invite regular members'
);

select is(
  public.has_org_permission('20000000-0000-4000-8000-000000000001', 'hr.payroll.manage'),
  true,
  'Payroll access is independently grantable to an authorized HR role'
);

select results_eq(
  $$select count(*)::bigint from public.leave_requests where organization_id = '20000000-0000-4000-8000-000000000001'$$,
  $$values (3::bigint)$$,
  'HR role can read its organization leave queue'
);

set local request.jwt.claim.sub = '10000000-0000-4000-8000-000000000005';
select results_eq(
  $$insert into public.leave_requests (organization_id, member_id, leave_type, start_date, end_date, reason) values ('20000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000005', 'Personal', '2026-12-16', '2026-12-16', 'RLS self cancel fixture') returning status::text$$,
  $$values ('pending'::text)$$,
  'Employee can submit a leave request to test cancellation'
);
select results_eq(
  $$update public.leave_requests set status = 'cancelled' where organization_id = '20000000-0000-4000-8000-000000000001' and member_id = '10000000-0000-4000-8000-000000000005' and reason = 'RLS self cancel fixture' returning status::text$$,
  $$values ('cancelled'::text)$$,
  'Employee can cancel their own pending leave request'
);
select results_eq(
  $$update public.leave_requests set status = 'cancelled' where organization_id = '20000000-0000-4000-8000-000000000001' and member_id = '10000000-0000-4000-8000-000000000002' and reason = 'RLS private leave fixture' returning status::text$$,
  $$select null::text where false$$,
  'Employee cannot cancel another member’s leave request'
);
set local request.jwt.claim.sub = '10000000-0000-4000-8000-000000000002';

select throws_ok(
  $$select public.review_leave_request('20000000-0000-4000-8000-000000000001', (select id from public.leave_requests where reason = 'RLS private leave fixture'), 'approved')$$,
  '22023', 'Insufficient leave balance for the requested dates',
  'HR cannot approve paid leave beyond the employee allocation'
);
select public.set_leave_balance('20000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000002', 2026, 'Annual', 2, 0);
select results_eq(
  $$select public.review_leave_request('20000000-0000-4000-8000-000000000001', (select id from public.leave_requests where reason = 'RLS private leave fixture'), 'approved')$$,
  $$values (true)$$,
  'HR role can approve a pending leave request'
);
select results_eq(
  $$select public.review_leave_request('20000000-0000-4000-8000-000000000001', (select id from public.leave_requests where reason = 'RLS holiday leave fixture'), 'approved')$$,
  $$values (true)$$,
  'HR can approve leave on an organization holiday without consuming paid leave days'
);
select results_eq(
  $$select public.deactivate_organization_holiday('20000000-0000-4000-8000-000000000001', current_setting('test.holiday_id')::uuid)$$,
  $$values (true)$$,
  'HR can remove a date from the active holiday calendar without deleting its audit history'
);
select ok(exists (
  select 1 from public.audit_logs where organization_id = '20000000-0000-4000-8000-000000000001'
    and entity_type = 'organization_holidays' and entity_id = current_setting('test.holiday_id') and action = 'update'
), 'Holiday calendar changes are audited');

select throws_ok(
  $$insert into public.leave_requests (organization_id, member_id, leave_type, start_date, end_date, duration, half_day_part) values ('20000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000002', 'Sick', '2026-12-14', '2026-12-15', 'half_day', 'morning')$$,
  '23514', null, 'Half-day leave must cover a single date'
);
select throws_ok(
  $$insert into public.leave_requests (organization_id, member_id, leave_type, start_date, end_date, duration) values ('20000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000002', 'Sick', '2026-12-14', '2026-12-14', 'half_day')$$,
  '23514', null, 'Half-day leave must specify morning or afternoon'
);
select results_eq(
  $$insert into public.leave_requests (organization_id, member_id, leave_type, start_date, end_date, duration, half_day_part, reason) values ('20000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000002', 'Sick', '2026-12-14', '2026-12-14', 'half_day', 'morning', 'RLS half-day fixture') returning duration || ':' || half_day_part$$,
  $$values ('half_day:morning'::text)$$,
  'Employee can submit a valid morning half-day request'
);
select results_eq(
  $$select public.set_leave_balance('20000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000002', 2026, 'Sick', 0.5, 0)$$,
  $$values (true)$$,
  'HR can allocate exactly half a day of sick leave'
);
select results_eq(
  $$select public.review_leave_request('20000000-0000-4000-8000-000000000001', (select id from public.leave_requests where reason = 'RLS half-day fixture'), 'approved')$$,
  $$values (true)$$,
  'Half-day approval deducts one half day from the allocation'
);
select ok(exists (
  select 1 from public.audit_logs
  where organization_id = '20000000-0000-4000-8000-000000000001'
    and entity_type = 'leave_requests'
    and changes -> 'after' ->> 'duration' = 'half_day'
    and changes -> 'after' ->> 'half_day_part' = 'morning'
), 'Half-day details are retained in the leave request audit trail');
insert into public.leave_requests (organization_id, member_id, leave_type, start_date, end_date, reason)
values ('20000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000002', 'Sick', '2026-12-15', '2026-12-15', 'RLS over-balance full-day fixture');
select throws_ok(
  $$select public.review_leave_request('20000000-0000-4000-8000-000000000001', (select id from public.leave_requests where reason = 'RLS over-balance full-day fixture'), 'approved')$$,
  '22023', 'Insufficient leave balance for the requested dates',
  'A full day cannot be approved after the half-day balance is consumed'
);

set local request.jwt.claim.sub = '10000000-0000-4000-8000-000000000001';

select results_eq(
  $$select public.set_leave_balance('20000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000002', extract(year from now() at time zone (select timezone from public.organizations where id = '20000000-0000-4000-8000-000000000001'))::integer, 'Annual', 12, 1)$$,
  $$values (true)$$,
  'Owner can allocate annual leave to an employee'
);

select results_eq(
  $$select public.set_leave_balance('20000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000001', extract(year from now() at time zone (select timezone from public.organizations where id = '20000000-0000-4000-8000-000000000001'))::integer, 'Annual', 20, 0)$$,
  $$values (true)$$,
  'Owner can allocate a separate leave balance for themselves'
);

select results_eq(
  $$select public.set_leave_balance('20000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000003', extract(year from now() at time zone (select timezone from public.organizations where id = '20000000-0000-4000-8000-000000000001'))::integer, 'Annual', 15, 0)$$,
  $$values (true)$$,
  'Owner can allocate leave to a manager'
);

set local request.jwt.claim.sub = '10000000-0000-4000-8000-000000000003';

select results_eq(
  $$select count(*)::bigint from public.leave_balances where organization_id = '20000000-0000-4000-8000-000000000001'$$,
  $$values (1::bigint)$$,
  'Employee without HR permission can read only their own leave balance'
);

select results_eq(
  $$select count(*)::bigint from public.leave_balances where member_id = '10000000-0000-4000-8000-000000000001'$$,
  $$values (0::bigint)$$,
  'Employee without HR permission cannot read an owner leave balance'
);

select throws_ok(
  $$select public.set_leave_balance('20000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000003', 2026, 'Annual', 30, 0)$$,
  '42501', 'Not authorized to manage leave balances',
  'Manager without HR leave permission cannot change a balance'
);

set local request.jwt.claim.sub = '10000000-0000-4000-8000-000000000002';

select results_eq(
  $$select count(*)::bigint from public.leave_balances where organization_id = '20000000-0000-4000-8000-000000000001'$$,
  $$values (4::bigint)$$,
  'HR role can review all employee leave balances in its organization'
);

select results_eq(
  $$select entitled_days::numeric, adjustment_days::numeric from public.leave_balances where member_id = '10000000-0000-4000-8000-000000000002' and leave_type = 'Annual'$$,
  $$values (12::numeric, 1::numeric)$$,
  'HR sees the employee allocation and adjustment values'
);

select results_eq(
  $$select public.set_leave_balance('20000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000002', extract(year from now() at time zone (select timezone from public.organizations where id = '20000000-0000-4000-8000-000000000001'))::integer, 'Annual', 14, -1)$$,
  $$values (true)$$,
  'HR can update an employee leave allocation'
);

select results_eq(
  $$select entitled_days::numeric, adjustment_days::numeric from public.leave_balances where member_id = '10000000-0000-4000-8000-000000000002' and leave_type = 'Annual'$$,
  $$values (14::numeric, -1::numeric)$$,
  'Updated leave allocation is recorded'
);

select throws_ok(
  $$select public.set_leave_balance('20000000-0000-4000-8000-000000000002', '10000000-0000-4000-8000-000000000004', 2026, 'Annual', 10, 0)$$,
  '42501', 'Not authorized to manage leave balances',
  'HR member cannot allocate leave in another tenant'
);

set local request.jwt.claim.sub = '10000000-0000-4000-8000-000000000001';

select public.create_invoice_with_item(
  '20000000-0000-4000-8000-000000000001',
  (select id from public.clients where organization_id = '20000000-0000-4000-8000-000000000001' and name = 'RLS fixture tenant A'),
  'RLS-INVOICE-001', 'INR', 0, current_date, current_date + 30, 'Test service', 1, 100
);

update public.invoices set status = 'sent'
where organization_id = '20000000-0000-4000-8000-000000000001' and invoice_number = 'RLS-INVOICE-001';

insert into public.invoice_payments (organization_id, invoice_id, amount, currency, method, recorded_by)
select '20000000-0000-4000-8000-000000000001', id, 40, 'INR', 'bank_transfer', '10000000-0000-4000-8000-000000000001'
from public.invoices where organization_id = '20000000-0000-4000-8000-000000000001' and invoice_number = 'RLS-INVOICE-001';

select results_eq(
  $$select i.status::text, i.subtotal::numeric, i.amount_paid::numeric,
      (select count(*)::bigint from public.invoice_items it where it.organization_id = i.organization_id and it.invoice_id = i.id)
    from public.invoices i where i.organization_id = '20000000-0000-4000-8000-000000000001' and i.invoice_number = 'RLS-INVOICE-001'$$,
  $$values ('partially_paid'::text, 100::numeric, 40::numeric, 1::bigint)$$,
  'Itemized invoice calculates its subtotal and partial payment updates its balance'
);

select throws_ok(
  $$insert into public.invoice_payments (organization_id, invoice_id, amount, currency, method) select '20000000-0000-4000-8000-000000000001', id, 61, 'INR', 'bank_transfer' from public.invoices where organization_id = '20000000-0000-4000-8000-000000000001' and invoice_number = 'RLS-INVOICE-001' returning id$$,
  'P0001', 'Payment exceeds remaining invoice balance',
  'Invoice payment ledger rejects an overpayment'
);

select throws_ok(
  $$insert into public.invoice_payments (organization_id, invoice_id, amount, currency, method) select '20000000-0000-4000-8000-000000000001', id, 1, 'USD', 'bank_transfer' from public.invoices where organization_id = '20000000-0000-4000-8000-000000000001' and invoice_number = 'RLS-INVOICE-001' returning id$$,
  'P0001', 'Payment currency must match invoice currency',
  'Invoice payment ledger rejects a currency mismatch'
);

insert into public.invoice_payments (organization_id, invoice_id, amount, currency, method, recorded_by)
select '20000000-0000-4000-8000-000000000001', id, 60, 'INR', 'bank_transfer', '10000000-0000-4000-8000-000000000001'
from public.invoices where organization_id = '20000000-0000-4000-8000-000000000001' and invoice_number = 'RLS-INVOICE-001';

select results_eq(
  $$select status::text, amount_paid::numeric from public.invoices where organization_id = '20000000-0000-4000-8000-000000000001' and invoice_number = 'RLS-INVOICE-001'$$,
  $$values ('paid'::text, 100::numeric)$$,
  'Final invoice payment settles the recorded balance'
);

select results_eq(
  $$select public.revoke_org_invitation('20000000-0000-4000-8000-000000000001', (select id from public.org_invitations where email = 'rls-invite-a@example.test'))$$,
  $$values (true)$$,
  'Owner can revoke a pending invitation'
);

select results_eq(
  $$insert into public.employee_kpi_goals (organization_id, member_id, metric_key, title, target, unit, period_start, period_end) values ('20000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000002', 'tasks_completed', 'RLS owner-created KPI goal', 12, 'count', '2026-12-01', '2026-12-31') returning title::text$$,
  $$values ('RLS owner-created KPI goal'::text)$$,
  'Organization owner can create an employee KPI goal'
);

select results_eq(
  $$select public.set_member_department('20000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000002', 'Sales')$$,
  $$values (true)$$,
  'Organization owner can assign a department to an employee'
);

set local request.jwt.claim.sub = '10000000-0000-4000-8000-000000000001';

select results_eq(
  $$insert into public.employee_kpi_goals (organization_id, member_id, metric_key, title, target, unit, department_snapshot, period_start, period_end) values ('20000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000002', 'custom', 'Qualified follow-ups completed', 40, 'count', 'Sales', '2026-12-01', '2026-12-31') returning department_snapshot::text, actual_value::numeric$$,
  $$values ('Sales'::text, 0::numeric)$$,
  'Organization owner can create a department-scoped KPI with manager-recorded progress'
);

do $$ begin
  perform public.record_employee_kpi_progress(
    '20000000-0000-4000-8000-000000000001',
    (select id from public.employee_kpi_goals where member_id = '10000000-0000-4000-8000-000000000002' and metric_key = 'custom' and title = 'Qualified follow-ups completed'),
    12, 'Initial baseline from the sales report'
  );
end $$;

select results_eq(
  $$select public.record_employee_kpi_progress('20000000-0000-4000-8000-000000000001', (select id from public.employee_kpi_goals where member_id = '10000000-0000-4000-8000-000000000002' and metric_key = 'custom' and title = 'Qualified follow-ups completed'), 15, 'Updated follow-up count verified in CRM')$$,
  $$values (15::numeric)$$,
  'Organization owner can append an evidence-backed KPI progress update'
);

select throws_ok(
  $$update public.employee_kpi_goals set actual_value = 20 where member_id = '10000000-0000-4000-8000-000000000002' and metric_key = 'custom' and title = 'Qualified follow-ups completed'$$,
  '42501', null,
  'Manager cannot bypass KPI evidence by directly changing the actual value'
);

select throws_ok(
  $$insert into public.employee_kpi_goals (organization_id, member_id, metric_key, title, target, actual_value, unit, department_snapshot, period_start, period_end) values ('20000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000002', 'custom', 'Unverified result injection', 10, 9, 'count', 'Sales', '2026-12-01', '2026-12-31')$$,
  '42501', null,
  'Manager cannot insert a KPI goal with an unverified actual value'
);

insert into public.employee_kpi_goals (organization_id, member_id, metric_key, title, target, unit, department_snapshot, period_start, period_end)
values ('20000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000001', 'custom', 'Owner-only KPI evidence', 5, 'count', '', '2026-12-01', '2026-12-31');
select public.record_employee_kpi_progress(
  '20000000-0000-4000-8000-000000000001',
  (select id from public.employee_kpi_goals where member_id = '10000000-0000-4000-8000-000000000001' and title = 'Owner-only KPI evidence'),
  1, 'Private owner evidence for RLS check'
);

set local request.jwt.claim.sub = '10000000-0000-4000-8000-000000000002';

select results_eq(
  $$select actual_value::numeric, department_snapshot::text from public.employee_kpi_goals where member_id = '10000000-0000-4000-8000-000000000002' and metric_key = 'custom' and title = 'Qualified follow-ups completed'$$,
  $$values (15::numeric, 'Sales'::text)$$,
  'Employee can read their own department KPI progress'
);

select results_eq(
  $$select actual_value::numeric, evidence::text from public.employee_kpi_updates where goal_id = (select id from public.employee_kpi_goals where member_id = '10000000-0000-4000-8000-000000000002' and title = 'Qualified follow-ups completed') and evidence = 'Updated follow-up count verified in CRM'$$,
  $$values (15::numeric, 'Updated follow-up count verified in CRM'::text)$$,
  'Employee can read the evidence history for their own KPI'
);

select results_eq(
  $$select evidence::text from public.employee_kpi_updates where goal_id = (select id from public.employee_kpi_goals where member_id = '10000000-0000-4000-8000-000000000001' and title = 'Owner-only KPI evidence')$$,
  $$select null::text where false$$,
  'Employee cannot read another member’s KPI evidence'
);

select throws_ok(
  $$update public.employee_kpi_goals set actual_value = 100 where member_id = '10000000-0000-4000-8000-000000000002' and metric_key = 'custom' and title = 'Qualified follow-ups completed'$$,
  '42501', null,
  'Employee cannot change manager-recorded KPI progress'
);

select throws_ok(
  $$update public.employee_kpi_updates set evidence = 'Changed after submission' where evidence = 'Updated follow-up count verified in CRM'$$,
  '42501', null,
  'Employee cannot edit append-only KPI evidence history'
);

select throws_ok(
  $$insert into public.employee_kpi_updates (organization_id, goal_id, previous_value, actual_value, evidence, actor_id) values ('20000000-0000-4000-8000-000000000001', (select id from public.employee_kpi_goals where member_id = '10000000-0000-4000-8000-000000000002' and title = 'Qualified follow-ups completed'), 15, 20, 'Direct evidence insertion attempt', '10000000-0000-4000-8000-000000000002')$$,
  '42501', null,
  'Employee cannot insert progress history outside the manager RPC'
);

select throws_ok(
  $$select public.record_employee_kpi_progress('20000000-0000-4000-8000-000000000001', (select id from public.employee_kpi_goals where member_id = '10000000-0000-4000-8000-000000000002' and title = 'Qualified follow-ups completed'), 16, 'Employee attempted unauthorized change')$$,
  '42501', 'Performance permission required',
  'Employee cannot submit a manager-only KPI progress update'
);

select is(
  public.has_org_permission('20000000-0000-4000-8000-000000000001', 'tasks.self.update'),
  true,
  'Assigned employee receives the narrow task progress permission'
);

select is(
  public.set_assigned_task_status('20000000-0000-4000-8000-000000000001', '51000000-0000-4000-8000-000000000001', 'in_progress'),
  true,
  'Employee can update status for an assigned task'
);

select results_eq(
  $$select title::text, status::text from public.tasks where id = '51000000-0000-4000-8000-000000000001'$$,
  $$values ('RLS fixture task A'::text, 'in_progress'::text)$$,
  'Self-service status update leaves task details intact'
);

select throws_ok(
  $$select public.set_assigned_task_status('20000000-0000-4000-8000-000000000001', '51000000-0000-4000-8000-000000000003', 'done')$$,
  '42501', 'Assigned task not found',
  'Employee cannot update a task assigned to another teammate'
);

select results_eq(
  $$update public.tasks set title = 'RLS forged task edit' where id = '51000000-0000-4000-8000-000000000001' returning title::text$$,
  $$select null::text where false$$,
  'Self-service task permission cannot edit task details directly'
);

select results_eq(
  $$select title::text from public.tasks where id = '51000000-0000-4000-8000-000000000001'$$,
  $$values ('RLS fixture task A'::text)$$,
  'Rejected direct task edit leaves the task unchanged'
);

select results_eq(
  $$insert into public.task_comments (organization_id, task_id, body) values ('20000000-0000-4000-8000-000000000001', '51000000-0000-4000-8000-000000000001', 'RLS assigned employee progress update') returning body::text$$,
  $$values ('RLS assigned employee progress update'::text)$$,
  'Employee can add a progress note to their assigned task'
);

select throws_ok(
  $$insert into public.task_comments (organization_id, task_id, body) values ('20000000-0000-4000-8000-000000000001', '51000000-0000-4000-8000-000000000003', 'RLS unauthorized coworker update') returning body::text$$,
  '42501', null,
  'Employee cannot add an update to another teammate task'
);

select results_eq(
  $$select title::text from public.tasks where organization_id = '20000000-0000-4000-8000-000000000001' order by title$$,
  $$values ('RLS fixture task A'::text)$$,
  'Employee task view shows only their assigned work'
);

select results_eq(
  $$select body::text from public.task_comments where body = 'RLS owner task private note'$$,
  $$select null::text where false$$,
  'Employee cannot read updates from another teammate task'
);

select throws_ok(
  $$select public.set_assigned_task_status('20000000-0000-4000-8000-000000000002', '51000000-0000-4000-8000-000000000002', 'done')$$,
  '42501', 'Not authorized to update assigned tasks',
  'Employee cannot update a task across tenant boundaries'
);

set local request.jwt.claim.sub = '10000000-0000-4000-8000-000000000001';

select is(
  public.save_attendance_policy('20000000-0000-4000-8000-000000000001', 15),
  15,
  'Owner can configure an organization attendance grace period'
);

select is(
  (select late_grace_minutes::integer from public.attendance_policies where organization_id = '20000000-0000-4000-8000-000000000001'),
  15,
  'Attendance policy is stored per organization'
);

select throws_ok(
  $$select public.save_attendance_policy('20000000-0000-4000-8000-000000000001', 181)$$,
  '22023', 'Invalid attendance grace period',
  'Attendance grace period is bounded to 180 minutes'
);

set local request.jwt.claim.sub = '10000000-0000-4000-8000-000000000005';

select throws_ok(
  $$select public.save_attendance_policy('20000000-0000-4000-8000-000000000001', 5)$$,
  '42501', 'Not authorized to manage attendance policy',
  'Employee without HR attendance permission cannot change the grace period'
);

set local request.jwt.claim.sub = '10000000-0000-4000-8000-000000000001';

select ok(
  public.save_employee_shift_schedule(
    '20000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000002',
    extract(dow from (now() at time zone (select timezone from public.organizations where id = '20000000-0000-4000-8000-000000000001'))::date)::integer,
    '00:00', '23:59', 0,
    (now() at time zone (select timezone from public.organizations where id = '20000000-0000-4000-8000-000000000001'))::date
  ) is not null,
  'Attendance snapshot test has a current organization-local work shift'
);

set local request.jwt.claim.sub = '10000000-0000-4000-8000-000000000004';

select throws_ok(
  $$select public.record_attendance('20000000-0000-4000-8000-000000000001', 'check_in')$$,
  '42501', 'Not authorized to record attendance',
  'Tenant B employee cannot record attendance in Tenant A'
);

set local request.jwt.claim.sub = '10000000-0000-4000-8000-000000000002';

select is(
  (public.record_attendance('20000000-0000-4000-8000-000000000001', 'check_in')).member_id,
  '10000000-0000-4000-8000-000000000002'::uuid,
  'Employee can check in for their own attendance'
);

select is(
  (public.record_attendance('20000000-0000-4000-8000-000000000001', 'check_in')).scheduled_start_at,
  '00:00'::time,
  'Check-in snapshots the scheduled start for its organization-local weekday'
);

select is(
  (public.record_attendance('20000000-0000-4000-8000-000000000001', 'check_in')).late_grace_minutes_at_checkin::integer,
  15,
  'Check-in snapshots the organization grace period'
);

select ok(
  (public.record_attendance('20000000-0000-4000-8000-000000000001', 'check_in')).late_minutes >= 0,
  'Check-in stores a nonnegative lateness value beyond grace'
);

select is(
  (public.record_attendance('20000000-0000-4000-8000-000000000001', 'check_in')).member_id,
  '10000000-0000-4000-8000-000000000002'::uuid,
  'Repeated check-in is idempotent for the same organization day'
);

select is(
  (select count(*)::integer from public.attendance_days where organization_id = '20000000-0000-4000-8000-000000000001' and member_id = '10000000-0000-4000-8000-000000000002'),
  1,
  'Attendance has only one row per member and work date'
);

select ok(
  (public.record_attendance('20000000-0000-4000-8000-000000000001', 'check_out')).checked_out_at is not null,
  'Employee check-out records its timestamp'
);

set local request.jwt.claim.sub = '10000000-0000-4000-8000-000000000003';

select is(
  public.has_org_permission('20000000-0000-4000-8000-000000000001', 'hr.attendance.manage'),
  false,
  'Manager without the HR attendance permission cannot review team attendance'
);

select throws_ok(
  $$select public.save_attendance_policy('20000000-0000-4000-8000-000000000001', 20)$$,
  '42501', 'Not authorized to manage attendance policy',
  'Manager without HR attendance permission cannot change the grace period'
);

set local request.jwt.claim.sub = '10000000-0000-4000-8000-000000000001';

select is(
  (select count(*)::integer from public.attendance_days where organization_id = '20000000-0000-4000-8000-000000000001'),
  2,
  'Organization owner can review team attendance'
);

-- Add one employee-only record after the team-wide baseline assertions above.
set local role postgres;
insert into public.attendance_days (organization_id, member_id, work_date, checked_in_at, checked_out_at)
select '20000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000005',
  date_trunc('month', now() at time zone o.timezone)::date,
  (date_trunc('month', now() at time zone o.timezone)::date + time '09:00') at time zone o.timezone,
  ((date_trunc('month', now() at time zone o.timezone)::date + time '09:00') at time zone o.timezone) + interval '8 hours'
from public.organizations o where o.id = '20000000-0000-4000-8000-000000000001';
insert into public.attendance_days (organization_id, member_id, work_date, checked_in_at, checked_out_at)
select '20000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000005',
  date_trunc('month', now() at time zone o.timezone)::date - 1,
  ((date_trunc('month', now() at time zone o.timezone)::date - 1 + time '09:00') at time zone o.timezone),
  ((date_trunc('month', now() at time zone o.timezone)::date - 1 + time '09:00') at time zone o.timezone) + interval '8 hours'
from public.organizations o where o.id = '20000000-0000-4000-8000-000000000001';
select set_config('test.attendance_month', (
  select max(work_date)::text from public.attendance_days
  where organization_id = '20000000-0000-4000-8000-000000000001'
    and member_id = '10000000-0000-4000-8000-000000000005'
), true);
set local role authenticated;

set local request.jwt.claim.sub = '10000000-0000-4000-8000-000000000001';
select results_eq(
  $$select member_id::text, days_present, completed_days from public.attendance_month_summary('20000000-0000-4000-8000-000000000001', current_setting('test.attendance_month')::date) order by member_id$$,
  $$values ('10000000-0000-4000-8000-000000000002'::text, 1::bigint, 1::bigint), ('10000000-0000-4000-8000-000000000003'::text, 1::bigint, 1::bigint), ('10000000-0000-4000-8000-000000000005'::text, 1::bigint, 1::bigint)$$,
  'Owner monthly attendance report includes each employee with records in the selected month'
);
select ok(
  (select sum(elapsed_seconds) > 0 from public.attendance_month_summary('20000000-0000-4000-8000-000000000001', current_setting('test.attendance_month')::date)),
  'Monthly attendance report calculates positive elapsed hours for completed shifts'
);
select is(
  (select count(*)::integer from public.attendance_month_summary('20000000-0000-4000-8000-000000000001', (current_setting('test.attendance_month')::date - interval '1 month')::date)),
  1,
  'Monthly attendance report excludes records outside the selected calendar month'
);

set local request.jwt.claim.sub = '10000000-0000-4000-8000-000000000003';
select results_eq(
  $$select member_id::text, days_present from public.attendance_month_summary('20000000-0000-4000-8000-000000000001', current_setting('test.attendance_month')::date) order by member_id$$,
  $$values ('10000000-0000-4000-8000-000000000003'::text, 1::bigint)$$,
  'Manager without HR attendance permission receives only their own monthly totals'
);

set local request.jwt.claim.sub = '10000000-0000-4000-8000-000000000005';
select results_eq(
  $$select member_id::text, days_present from public.attendance_month_summary('20000000-0000-4000-8000-000000000001', current_setting('test.attendance_month')::date) order by member_id$$,
  $$values ('10000000-0000-4000-8000-000000000005'::text, 1::bigint)$$,
  'Employee monthly attendance report is limited to their own records'
);

set local request.jwt.claim.sub = '10000000-0000-4000-8000-000000000002';
select is(
  (select count(*)::integer from public.attendance_month_summary('20000000-0000-4000-8000-000000000001', current_setting('test.attendance_month')::date)),
  3,
  'HR-authorized member can review the organization monthly attendance totals'
);

set local request.jwt.claim.sub = '10000000-0000-4000-8000-000000000004';
select is(
  (select count(*)::integer from public.attendance_month_summary('20000000-0000-4000-8000-000000000001', current_setting('test.attendance_month')::date)),
  0,
  'Different-tenant owner cannot retrieve monthly attendance records'
);

set local request.jwt.claim.sub = '10000000-0000-4000-8000-000000000002';

select is(
  public.submit_attendance_correction(
    '20000000-0000-4000-8000-000000000001',
    (select id from public.attendance_days where member_id = '10000000-0000-4000-8000-000000000002' order by created_at desc limit 1),
    (now() at time zone (select timezone from public.organizations where id = '20000000-0000-4000-8000-000000000001')) - interval '8 hours',
    (now() at time zone (select timezone from public.organizations where id = '20000000-0000-4000-8000-000000000001')) - interval '1 hour',
    'Clock was recorded late'
  ) is not null,
  true,
  'Employee can submit a correction for their own attendance record'
);

select results_eq(
  $$select status::text from public.attendance_corrections where member_id = '10000000-0000-4000-8000-000000000002'$$,
  $$values ('pending'::text)$$,
  'Employee correction starts in the pending review state'
);

select results_eq(
  $$select count(*)::bigint from public.attendance_corrections where organization_id = '20000000-0000-4000-8000-000000000001'$$,
  $$values (1::bigint)$$,
  'Employee can read their own correction request'
);

select throws_ok(
  $$select public.submit_attendance_correction('20000000-0000-4000-8000-000000000001', (select id from public.attendance_days where member_id = '10000000-0000-4000-8000-000000000003' order by created_at desc limit 1), (now() at time zone (select timezone from public.organizations where id = '20000000-0000-4000-8000-000000000001')) - interval '8 hours', (now() at time zone (select timezone from public.organizations where id = '20000000-0000-4000-8000-000000000001')) - interval '1 hour', 'Attempt to edit coworker')$$,
  '42501', 'Attendance record not found',
  'Employee cannot request a correction for a coworker attendance record'
);

select throws_ok(
  $$select public.submit_attendance_correction('20000000-0000-4000-8000-000000000001', (select id from public.attendance_days where member_id = '10000000-0000-4000-8000-000000000002' order by created_at desc limit 1), (now() at time zone (select timezone from public.organizations where id = '20000000-0000-4000-8000-000000000001')) - interval '8 hours', (now() at time zone (select timezone from public.organizations where id = '20000000-0000-4000-8000-000000000001')) - interval '1 hour', 'Duplicate request')$$,
  '23505', 'A correction is already pending for this workday',
  'Employee cannot create a second pending correction for a workday'
);

set local request.jwt.claim.sub = '10000000-0000-4000-8000-000000000003';

select results_eq(
  $$select count(*)::bigint from public.attendance_corrections where organization_id = '20000000-0000-4000-8000-000000000001'$$,
  $$values (0::bigint)$$,
  'Manager without HR attendance permission cannot read correction requests'
);

select throws_ok(
  $$select public.review_attendance_correction('20000000-0000-4000-8000-000000000001', (select id from public.attendance_corrections limit 1), 'approved')$$,
  '42501', 'Not authorized to review attendance corrections',
  'Manager without HR attendance permission cannot approve a correction'
);

set local request.jwt.claim.sub = '10000000-0000-4000-8000-000000000002';

select results_eq(
  $$select count(*)::bigint from public.attendance_corrections where organization_id = '20000000-0000-4000-8000-000000000001'$$,
  $$values (1::bigint)$$,
  'HR role can read attendance correction requests for its organization'
);

select is(
  public.save_attendance_policy('20000000-0000-4000-8000-000000000001', 60),
  60,
  'Changing the current grace policy does not alter an existing check-in snapshot'
);

select results_eq(
  $$select public.review_attendance_correction('20000000-0000-4000-8000-000000000001', (select id from public.attendance_corrections limit 1), 'approved')$$,
  $$values (true)$$,
  'HR role can approve an attendance correction'
);

select results_eq(
  $$select status::text, decided_by::text from public.attendance_corrections where organization_id = '20000000-0000-4000-8000-000000000001'$$,
  $$values ('approved'::text, '10000000-0000-4000-8000-000000000002'::text)$$,
  'Approved correction records its status and HR reviewer'
);

select results_eq(
  $$select d.checked_in_at, d.checked_out_at from public.attendance_days d join public.attendance_corrections c on c.organization_id = d.organization_id and c.attendance_id = d.id where c.organization_id = '20000000-0000-4000-8000-000000000001'$$,
  $$select ((now() at time zone o.timezone) - interval '8 hours') at time zone o.timezone, ((now() at time zone o.timezone) - interval '1 hour') at time zone o.timezone from public.organizations o where o.id = '20000000-0000-4000-8000-000000000001'$$,
  'Approval applies corrected organization-local times to the attendance record'
);

select is(
  (select d.late_minutes from public.attendance_days d join public.attendance_corrections c on c.organization_id = d.organization_id and c.attendance_id = d.id where c.organization_id = '20000000-0000-4000-8000-000000000001'),
  (select greatest(0, floor(extract(epoch from (((c.proposed_check_in at time zone o.timezone)::time) - d.scheduled_start_at)) / 60)::integer - d.late_grace_minutes_at_checkin::integer) from public.attendance_days d join public.attendance_corrections c on c.organization_id = d.organization_id and c.attendance_id = d.id join public.organizations o on o.id = d.organization_id where c.organization_id = '20000000-0000-4000-8000-000000000001'),
  'HR approval recalculates lateness using the grace snapshot from check-in'
);

select throws_ok(
  $$select public.submit_attendance_correction('20000000-0000-4000-8000-000000000002', (select id from public.attendance_days where member_id = '10000000-0000-4000-8000-000000000002' limit 1), now()::timestamp, null::timestamp, 'Cross tenant attempt')$$,
  '42501', 'Not authorized to request attendance correction',
  'Employee cannot create attendance corrections across tenant boundaries'
);

select ok(
  public.save_employee_shift_schedule('20000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000002', 1, '09:30', '18:30', 60, current_date) is not null,
  'HR can assign a weekday shift to an employee in its organization'
);

select is(
  (select count(*)::integer from public.employee_shift_schedules where organization_id = '20000000-0000-4000-8000-000000000001' and member_id = '10000000-0000-4000-8000-000000000002' and weekday = 1 and effective_from = current_date),
  1,
  'Employee can read their own weekday shift schedule'
);

select is(
  public.save_employee_weekly_shift_schedule(
    '20000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000002', current_date + 10,
    '[{"weekday":0,"working_day":false},{"weekday":1,"working_day":true,"starts_at":"09:30","ends_at":"18:30","break_minutes":60},{"weekday":2,"working_day":true,"starts_at":"09:30","ends_at":"18:30","break_minutes":60},{"weekday":3,"working_day":true,"starts_at":"09:30","ends_at":"18:30","break_minutes":60},{"weekday":4,"working_day":true,"starts_at":"09:30","ends_at":"18:30","break_minutes":60},{"weekday":5,"working_day":true,"starts_at":"09:30","ends_at":"18:30","break_minutes":60},{"weekday":6,"working_day":false}]'::jsonb
  ),
  7,
  'HR can save a complete seven-day employee roster in one operation'
);

select results_eq(
  $$select count(*)::integer, count(*) filter (where not is_working_day)::integer, count(*) filter (where not is_working_day and starts_at is null and ends_at is null and break_minutes = 0)::integer from public.employee_shift_schedules where organization_id = '20000000-0000-4000-8000-000000000001' and member_id = '10000000-0000-4000-8000-000000000002' and effective_from = current_date + 10$$,
  $$values (7, 2, 2)$$,
  'Weekly roster persists five workdays and explicit off days'
);

select is(
  public.save_employee_weekly_shift_schedule(
    '20000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000002', current_date + 10,
    '[{"weekday":0,"working_day":false},{"weekday":1,"working_day":true,"starts_at":"09:30","ends_at":"18:30","break_minutes":60},{"weekday":2,"working_day":true,"starts_at":"09:30","ends_at":"18:30","break_minutes":60},{"weekday":3,"working_day":true,"starts_at":"09:30","ends_at":"18:30","break_minutes":60},{"weekday":4,"working_day":true,"starts_at":"09:30","ends_at":"18:30","break_minutes":60},{"weekday":5,"working_day":true,"starts_at":"09:30","ends_at":"18:30","break_minutes":60},{"weekday":6,"working_day":false}]'::jsonb
  ),
  7,
  'Saving the same effective roster again is safe'
);

select is(
  (select count(*)::integer from public.employee_shift_schedules where organization_id = '20000000-0000-4000-8000-000000000001' and member_id = '10000000-0000-4000-8000-000000000002' and effective_from = current_date + 10),
  7,
  'Repeated roster save updates the same seven days without duplicates'
);

select throws_ok(
  $$select public.save_employee_weekly_shift_schedule('20000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000002', current_date + 11, '[{"weekday":1,"working_day":true,"starts_at":"09:30","ends_at":"18:30","break_minutes":60}]'::jsonb)$$,
  '22023', 'A complete seven-day shift roster is required',
  'Incomplete weekly rosters are rejected atomically'
);

set local request.jwt.claim.sub = '10000000-0000-4000-8000-000000000003';

select is(
  (select count(*)::integer from public.employee_shift_schedules where organization_id = '20000000-0000-4000-8000-000000000001'),
  0,
  'Manager without HR attendance permission cannot read employee shift schedules'
);

select throws_ok(
  $$select public.save_employee_shift_schedule('20000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000002', 2, '09:30', '18:30', 60, current_date)$$,
  '42501', 'Not authorized to manage employee shifts',
  'Manager without HR attendance permission cannot change employee shifts'
);

select throws_ok(
  $$select public.save_employee_weekly_shift_schedule('20000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000002', current_date, '[]'::jsonb)$$,
  '42501', 'Not authorized to manage employee shifts',
  'Manager without HR attendance permission cannot change weekly rosters'
);

set local request.jwt.claim.sub = '10000000-0000-4000-8000-000000000002';

select throws_ok(
  $$select public.save_employee_shift_schedule('20000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000002', 1, '09:30', '18:30', 540, current_date)$$,
  '22023', 'Invalid shift schedule',
  'Shift cannot have a break equal to or longer than its duration'
);

-- Leave usage follows the effective roster, without exposing coworkers' schedule data.
set local request.jwt.claim.sub = '10000000-0000-4000-8000-000000000001';
select set_config('test.roster_sunday', (current_date + 20 + ((7 - extract(dow from current_date + 20)::integer) % 7))::text, true);
select results_eq(
  $$select public.save_employee_weekly_shift_schedule(
    '20000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000005', current_date + 20,
    '[{"weekday":0,"working_day":true,"starts_at":"09:00","ends_at":"17:00","break_minutes":30},{"weekday":1,"working_day":false},{"weekday":2,"working_day":false},{"weekday":3,"working_day":false},{"weekday":4,"working_day":false},{"weekday":5,"working_day":false},{"weekday":6,"working_day":false}]'::jsonb
  )$$,
  $$values (7)$$,
  'Owner can assign a Sunday-only roster for employee leave calculations'
);
select public.set_leave_balance('20000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000005', extract(year from current_setting('test.roster_sunday')::date)::integer, 'Personal', 1, 0);
set local request.jwt.claim.sub = '10000000-0000-4000-8000-000000000005';
insert into public.leave_requests (organization_id, member_id, leave_type, start_date, end_date, reason)
values ('20000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000005', 'Personal', current_setting('test.roster_sunday')::date, current_setting('test.roster_sunday')::date, 'Roster Sunday leave test');
set local request.jwt.claim.sub = '10000000-0000-4000-8000-000000000002';
select results_eq(
  $$select public.review_leave_request('20000000-0000-4000-8000-000000000001', (select id from public.leave_requests where reason = 'Roster Sunday leave test'), 'approved')$$,
  $$values (true)$$,
  'A roster working Sunday can be approved as one paid leave day'
);
set local request.jwt.claim.sub = '10000000-0000-4000-8000-000000000005';
select results_eq(
  $$select used_days from public.get_leave_usage('20000000-0000-4000-8000-000000000001', extract(year from current_setting('test.roster_sunday')::date)::integer) where member_id = '10000000-0000-4000-8000-000000000005' and leave_type = 'Personal'$$,
  $$values (1::numeric)$$,
  'Employee leave usage counts the Sunday from their roster'
);
select results_eq(
  $$select count(*)::integer from public.get_leave_usage('20000000-0000-4000-8000-000000000001', extract(year from current_setting('test.roster_sunday')::date)::integer) where member_id <> '10000000-0000-4000-8000-000000000005'$$,
  $$values (0)$$,
  'Employee leave usage RPC returns no coworker aggregates'
);
set local request.jwt.claim.sub = '10000000-0000-4000-8000-000000000002';
select results_eq(
  $$select used_days from public.get_leave_usage('20000000-0000-4000-8000-000000000001', extract(year from current_setting('test.roster_sunday')::date)::integer) where member_id = '10000000-0000-4000-8000-000000000005' and leave_type = 'Personal'$$,
  $$values (1::numeric)$$,
  'HR with leave permission can review roster-aware team leave usage'
);
set local request.jwt.claim.sub = '10000000-0000-4000-8000-000000000005';
insert into public.leave_requests (organization_id, member_id, leave_type, start_date, end_date, reason)
values ('20000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000005', 'Personal', current_setting('test.roster_sunday')::date + 1, current_setting('test.roster_sunday')::date + 1, 'Roster off day leave test');
set local request.jwt.claim.sub = '10000000-0000-4000-8000-000000000002';
select results_eq(
  $$select public.review_leave_request('20000000-0000-4000-8000-000000000001', (select id from public.leave_requests where reason = 'Roster off day leave test'), 'approved')$$,
  $$values (true)$$,
  'HR can approve leave on an employee roster off day without charging a day'
);
select results_eq(
  $$select used_days from public.get_leave_usage('20000000-0000-4000-8000-000000000001', extract(year from current_setting('test.roster_sunday')::date)::integer) where member_id = '10000000-0000-4000-8000-000000000005' and leave_type = 'Personal'$$,
  $$values (1::numeric)$$,
  'Roster off-day leave does not reduce the approved leave balance'
);
set local request.jwt.claim.sub = '10000000-0000-4000-8000-000000000004';
select throws_ok(
  $$select count(*) from public.get_leave_usage('20000000-0000-4000-8000-000000000001', extract(year from current_setting('test.roster_sunday')::date)::integer)$$,
  '42501', 'Not authorized to view leave usage',
  'A different-tenant owner cannot retrieve leave usage aggregates'
);

-- Sensitive compensation is visible to its employee or a payroll-authorized role.
set local request.jwt.claim.sub = '10000000-0000-4000-8000-000000000001';

select ok(
  public.set_employee_compensation('20000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000002', current_date, 50000, 3000, 5000, 'INR', 'Initial compensation') is not null,
  'Owner can record an employee compensation package'
);

select ok(
  public.set_employee_compensation('20000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000003', current_date, 40000, 2000, 0, 'INR', 'Manager compensation') is not null,
  'Owner can record manager compensation'
);

select ok(
  public.set_employee_compensation('20000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000002', (date_trunc('month', current_date) + interval '2 months')::date, 60000, 3500, 8000, 'INR', 'Annual increment') is not null,
  'Owner can add a future-dated increment to compensation history'
);

select results_eq(
  $$select monthly_base::numeric, monthly_allowance::numeric, monthly_bonus_target::numeric, effective_to from public.employee_compensation where member_id = '10000000-0000-4000-8000-000000000002' order by effective_from desc limit 1$$,
  $$select 60000::numeric, 3500::numeric, 8000::numeric, null::date$$,
  'New compensation becomes the latest open-ended record'
);

select results_eq(
  $$select monthly_base::numeric, effective_to from public.employee_compensation where member_id = '10000000-0000-4000-8000-000000000002' order by effective_from limit 1$$,
  $$select 50000::numeric, (date_trunc('month', current_date) + interval '2 months')::date - 1$$,
  'Salary change closes the previous record the day before the new effective date'
);

select is(
  (select changes ? 'monthly_base' from public.audit_logs where organization_id = '20000000-0000-4000-8000-000000000001' and entity_type = 'employee_compensation' order by id desc limit 1),
  false,
  'Compensation audit entry does not expose salary amounts'
);

select set_config('test.compensation_proposal', public.propose_employee_compensation(
  '20000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000003',
  (date_trunc('month', current_date) + interval '3 months')::date, 45000, 2500, 1500,
  'INR', 'Approved annual increment proposal'
)::text, true);
select is((select status from public.compensation_proposals where id = current_setting('test.compensation_proposal')::uuid),
  'pending', 'Founder can create a pending compensation proposal');
select is((select count(*)::integer from public.employee_compensation where member_id = '10000000-0000-4000-8000-000000000003'),
  1, 'A pending proposal does not change employee compensation');
set local request.jwt.claim.sub = '10000000-0000-4000-8000-000000000003';
select is((select count(*)::integer from public.compensation_proposals where id = current_setting('test.compensation_proposal')::uuid),
  1, 'Employee can see their own compensation proposal');
select throws_ok(
  $$select public.decide_compensation_proposal('20000000-0000-4000-8000-000000000001', current_setting('test.compensation_proposal')::uuid, 'approve')$$,
  '42501', 'Payroll permission required to decide compensation proposals',
  'Employee without payroll permission cannot decide a compensation proposal'
);
set local request.jwt.claim.sub = '10000000-0000-4000-8000-000000000001';
select throws_ok(
  $$select public.decide_compensation_proposal('20000000-0000-4000-8000-000000000001', current_setting('test.compensation_proposal')::uuid, 'approve')$$,
  '42501', 'A different payroll-authorized reviewer must decide this proposal',
  'Proposal author cannot approve their own compensation proposal'
);
set local request.jwt.claim.sub = '10000000-0000-4000-8000-000000000002';
select throws_ok(
  $$select public.set_employee_compensation('20000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000003', current_date + 90, 45000, 2500, 1500, 'INR', 'HR direct bypass attempt')$$,
  '42501', 'Only the organization owner can directly override compensation',
  'Payroll HR cannot bypass the second-person approval workflow'
);
select is(public.decide_compensation_proposal('20000000-0000-4000-8000-000000000001', current_setting('test.compensation_proposal')::uuid, 'approve'),
  true, 'A separate payroll-authorized reviewer can approve the proposal');
select results_eq(
  $$select p.status, p.decided_by::text, c.monthly_base::numeric from public.compensation_proposals p join public.employee_compensation c on c.organization_id = p.organization_id and c.member_id = p.member_id and c.effective_from = p.effective_from where p.id = current_setting('test.compensation_proposal')::uuid$$,
  $$values ('approved'::text, '10000000-0000-4000-8000-000000000002'::text, 45000::numeric)$$,
  'Approved proposal applies the pay change and records the reviewer'
);
select is((select changes ? 'monthly_base' from public.audit_logs where entity_type = 'compensation_proposals' and entity_id = current_setting('test.compensation_proposal') and action = 'approve'),
  false, 'Compensation proposal audit trail does not expose pay amounts');

select ok(public.save_employee_bank_details(
  '20000000-0000-4000-8000-000000000001',
  '10000000-0000-4000-8000-000000000002',
  'v1.AAAAAAAAAAAAAAAA.AAAAAAAAAAAAAAAAAAAAAA.AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',
  'v1', '6789'
) is not null, 'Payroll-authorized owner can save encrypted employee bank details');
select is((select changes ? 'encrypted_payload' or changes ? 'account_number' or changes::text like '%AAAAAAAAAAAAAAAA%' from public.audit_logs where entity_type = 'employee_bank_details' order by id desc limit 1),
  false, 'Bank detail audit event excludes ciphertext and account numbers');

set local request.jwt.claim.sub = '10000000-0000-4000-8000-000000000002';
select is((select count(*)::integer from public.employee_bank_details where organization_id = '20000000-0000-4000-8000-000000000001' and member_id = auth.uid()),
  1, 'Employee can read their own encrypted bank detail record');
set local request.jwt.claim.sub = '10000000-0000-4000-8000-000000000003';
select is((select count(*)::integer from public.employee_bank_details where organization_id = '20000000-0000-4000-8000-000000000001' and member_id = '10000000-0000-4000-8000-000000000002'),
  0, 'Manager without payroll permission cannot read a coworker bank detail record');
select throws_ok(
  $$select public.save_employee_bank_details('20000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000002', 'v1.AAAAAAAAAAAAAAAA.AAAAAAAAAAAAAAAAAAAAAA.AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA', 'v1', '6789')$$,
  '42501', 'Payroll permission required to manage employee bank details',
  'Manager without payroll permission cannot update bank details'
);
set local request.jwt.claim.sub = '10000000-0000-4000-8000-000000000004';
select is((select count(*)::integer from public.employee_bank_details where organization_id = '20000000-0000-4000-8000-000000000001'),
  0, 'A member of another tenant cannot read bank detail records');

set local request.jwt.claim.sub = '10000000-0000-4000-8000-000000000002';

select results_eq(
  $$select count(*)::bigint from public.employee_compensation where organization_id = '20000000-0000-4000-8000-000000000001'$$,
  $$values (4::bigint)$$,
  'Payroll-authorized HR role can read team compensation records'
);

set local request.jwt.claim.sub = '10000000-0000-4000-8000-000000000003';

select results_eq(
  $$select count(*)::bigint from public.employee_compensation where organization_id = '20000000-0000-4000-8000-000000000001'$$,
  $$values (2::bigint)$$,
  'Manager without payroll access can read only personal compensation'
);

select results_eq(
  $$select count(*)::bigint from public.employee_compensation where member_id = '10000000-0000-4000-8000-000000000002'$$,
  $$values (0::bigint)$$,
  'Manager cannot read another employee salary history'
);

select throws_ok(
  $$select public.set_employee_compensation('20000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000003', current_date + 30, 42000, 0, 0, 'INR', 'Unauthorized change')$$,
  '42501', 'Only the organization owner can directly override compensation',
  'Manager cannot bypass compensation proposal approval'
);

set local request.jwt.claim.sub = '10000000-0000-4000-8000-000000000001';

select ok(
  public.create_payroll_run('20000000-0000-4000-8000-000000000001', (date_trunc('month', current_date) + interval '1 month')::date) is not null,
  'Owner can create a monthly payroll draft'
);

select throws_ok(
  $$select public.log_payroll_export('20000000-0000-4000-8000-000000000001', (select id from public.payroll_runs where organization_id = '20000000-0000-4000-8000-000000000001'))$$,
  '22023', 'Only approved or paid payroll runs can be exported',
  'Draft payroll cannot be exported'
);

select results_eq(
  $$select count(*)::bigint from public.payroll_entries where organization_id = '20000000-0000-4000-8000-000000000001'$$,
  $$values (2::bigint)$$,
  'Payroll draft snapshots employees with compensation effective on the period start'
);

select results_eq(
  $$select base_salary::numeric, monthly_allowance::numeric, net_pay::numeric from public.payroll_entries where member_id = '10000000-0000-4000-8000-000000000002'$$,
  $$values (50000::numeric, 3000::numeric, 53000::numeric)$$,
  'Draft uses the effective salary and allowance without counting the bonus target as paid'
);

select throws_ok(
  $$select public.create_payroll_run('20000000-0000-4000-8000-000000000001', (date_trunc('month', current_date) + interval '1 month')::date)$$,
  '23505', 'A payroll run already exists for this month',
  'Payroll cannot create a duplicate run for a month'
);

select throws_ok(
  $$select public.create_payroll_run('20000000-0000-4000-8000-000000000001', date_trunc('month', current_date)::date + 1)$$,
  '22023', 'Payroll period must start on the first of a month',
  'Payroll periods must align to calendar months'
);

set local request.jwt.claim.sub = '10000000-0000-4000-8000-000000000002';

select results_eq(
  $$select count(*)::bigint from public.payroll_runs where organization_id = '20000000-0000-4000-8000-000000000001'$$,
  $$values (1::bigint)$$,
  'Payroll-authorized HR role can review the monthly run'
);

select results_eq(
  $$select public.update_payroll_entry('20000000-0000-4000-8000-000000000001', (select id from public.payroll_entries where member_id = '10000000-0000-4000-8000-000000000002'), 2000, 1000, 500, 'Approved quarterly bonus')$$,
  $$values (true)$$,
  'Payroll-authorized HR can adjust a draft bonus and deductions'
);

select results_eq(
  $$select bonus_paid::numeric, other_additions::numeric, deductions::numeric, net_pay::numeric from public.payroll_entries where member_id = '10000000-0000-4000-8000-000000000002'$$,
  $$values (2000::numeric, 1000::numeric, 500::numeric, 55500::numeric)$$,
  'Payroll net pay is recalculated from reviewed draft adjustments'
);

select throws_ok(
  $$select public.update_payroll_entry('20000000-0000-4000-8000-000000000001', (select id from public.payroll_entries where member_id = '10000000-0000-4000-8000-000000000002'), 0, 0, 60000, 'Too much deduction')$$,
  '22023', 'Deductions cannot exceed gross pay',
  'Payroll adjustments cannot create negative net pay'
);

select results_eq(
  $$select public.transition_payroll_run('20000000-0000-4000-8000-000000000001', (select id from public.payroll_runs where organization_id = '20000000-0000-4000-8000-000000000001'), 'approve')$$,
  $$values (true)$$,
  'Payroll-authorized HR can approve the reviewed draft'
);

select results_eq(
  $$select status::text, approved_by::text, paid_at from public.payroll_runs where organization_id = '20000000-0000-4000-8000-000000000001'$$,
  $$values ('approved'::text, '10000000-0000-4000-8000-000000000002'::text, null::timestamptz)$$,
  'Approved run records the authorized reviewer'
);

select results_eq(
  $$select public.transition_payroll_run('20000000-0000-4000-8000-000000000001', (select id from public.payroll_runs where organization_id = '20000000-0000-4000-8000-000000000001'), 'mark_paid')$$,
  $$values (true)$$,
  'Payroll-authorized HR can record that an approved run was paid'
);

select results_eq(
  $$select status::text, paid_by::text, paid_at is not null from public.payroll_runs where organization_id = '20000000-0000-4000-8000-000000000001'$$,
  $$values ('paid'::text, '10000000-0000-4000-8000-000000000002'::text, true)$$,
  'Paid run records who confirmed payment without initiating a transfer'
);

select lives_ok(
  $$select public.log_payroll_export('20000000-0000-4000-8000-000000000001', (select id from public.payroll_runs where organization_id = '20000000-0000-4000-8000-000000000001'))$$,
  'Payroll-authorized operator can create an audit record for an approved payroll export'
);

select is(
  (select changes ->> 'format' from public.audit_logs where entity_type = 'payroll_runs' and action = 'export' order by id desc limit 1),
  'csv',
  'Payroll export audit records the file format'
);

select is(
  (select changes ? 'net_pay' or changes ? 'base_salary' from public.audit_logs where entity_type = 'payroll_runs' and action = 'export' order by id desc limit 1),
  false,
  'Payroll export audit metadata does not expose salary amounts'
);

select is(
  (select changes ? 'net_pay' from public.audit_logs where organization_id = '20000000-0000-4000-8000-000000000001' and entity_type = 'payroll_runs' order by id desc limit 1),
  false,
  'Payroll audit history does not expose pay amounts'
);

select ok(exists (
  select 1 from public.audit_logs where organization_id = '20000000-0000-4000-8000-000000000001'
    and entity_type = 'payroll_runs' and action = 'export'
), 'Payroll-authorized HR can read payroll audit events');

select ok(not exists (
  select 1 from public.audit_logs where organization_id = '20000000-0000-4000-8000-000000000001'
    and entity_type = 'invoices'
), 'Payroll-authorized HR cannot read finance audit events');

set local request.jwt.claim.sub = '10000000-0000-4000-8000-000000000003';

select throws_ok(
  $$select public.log_payroll_export('20000000-0000-4000-8000-000000000001', (select id from public.payroll_runs where organization_id = '20000000-0000-4000-8000-000000000001'))$$,
  '42501', 'Payroll export access is required',
  'Manager without payroll permission cannot export salary data'
);

select results_eq(
  $$select count(*)::bigint from public.payroll_entries where organization_id = '20000000-0000-4000-8000-000000000001'$$,
  $$values (1::bigint)$$,
  'Employee can read their own payroll entry only'
);

select results_eq(
  $$select count(*)::bigint from public.payroll_entries where member_id = '10000000-0000-4000-8000-000000000002'$$,
  $$values (0::bigint)$$,
  'Employee cannot read another employee payslip data'
);

select throws_ok(
  $$select public.transition_payroll_run('20000000-0000-4000-8000-000000000001', (select id from public.payroll_runs where organization_id = '20000000-0000-4000-8000-000000000001'), 'approve')$$,
  '42501', 'Not authorized to manage payroll',
  'Manager cannot approve payroll without the separate permission'
);

select throws_ok(
  $$insert into public.payroll_entries (organization_id, payroll_run_id, member_id, currency, base_salary) select organization_id, id, '10000000-0000-4000-8000-000000000003', 'INR', 1 from public.payroll_runs where organization_id = '20000000-0000-4000-8000-000000000001' returning id$$,
  '42501', null,
  'Employee cannot write payroll entries directly'
);

set local request.jwt.claim.sub = '10000000-0000-4000-8000-000000000004';

select results_eq(
  $$select count(*)::bigint from public.compensation_proposals where organization_id = '20000000-0000-4000-8000-000000000001'$$,
  $$values (0::bigint)$$,
  'Other tenant member cannot read compensation proposals'
);

select results_eq(
  $$select count(*)::bigint from public.employee_compensation where organization_id = '20000000-0000-4000-8000-000000000001'$$,
  $$values (0::bigint)$$,
  'Other tenant member cannot read compensation history'
);

select results_eq(
  $$select count(*)::bigint from public.payroll_runs where organization_id = '20000000-0000-4000-8000-000000000001'$$,
  $$values (0::bigint)$$,
  'Other tenant member cannot read payroll runs'
);

select results_eq(
  $$select count(*)::bigint from public.payroll_entries where organization_id = '20000000-0000-4000-8000-000000000001'$$,
  $$values (0::bigint)$$,
  'Other tenant member cannot read payroll entries'
);

set local request.jwt.claim.sub = '10000000-0000-4000-8000-000000000001';

select ok(public.create_quotation_with_item(
  '20000000-0000-4000-8000-000000000001', '40000000-0000-4000-8000-000000000001',
  'RLS-QUOTE-001', 'INR', 180, current_date, current_date + 14,
  'Monthly content retainer', 2, 1000
) is not null, 'Finance owner can create an itemized quotation draft');

select results_eq(
  $$select status::text, subtotal::numeric, tax::numeric, total::numeric from public.quotations where quotation_number = 'RLS-QUOTE-001'$$,
  $$values ('draft'::text, 2000::numeric, 180::numeric, 2180::numeric)$$,
  'Quotation subtotal and total are computed from the line item'
);
select throws_ok(
  $$update public.quotations set status = 'accepted' where quotation_number = 'RLS-QUOTE-001'$$,
  '22023', 'Invalid quotation transition', 'Quotation status cannot skip the sent stage'
);

select ok(public.transition_quotation('20000000-0000-4000-8000-000000000001', (select id from public.quotations where quotation_number = 'RLS-QUOTE-001'), 'send'), 'Finance owner can mark a draft quotation sent');
select results_eq($$select status::text from public.quotations where quotation_number = 'RLS-QUOTE-001'$$, $$values ('sent'::text)$$, 'Sent quotation has a distinct lifecycle status');
select ok(public.transition_quotation('20000000-0000-4000-8000-000000000001', (select id from public.quotations where quotation_number = 'RLS-QUOTE-001'), 'accept'), 'Finance owner can record acceptance for a valid sent quotation');
select results_eq($$select status::text from public.quotations where quotation_number = 'RLS-QUOTE-001'$$, $$values ('accepted'::text)$$, 'Accepted quotation is ready for conversion');

select ok(public.convert_quotation_to_invoice('20000000-0000-4000-8000-000000000001', (select id from public.quotations where quotation_number = 'RLS-QUOTE-001'), 'RLS-QUOTE-INVOICE-001', current_date, current_date + 7) is not null, 'Accepted quotation converts to a draft invoice');
select results_eq(
  $$select i.id::text from public.invoices i where i.invoice_number = 'RLS-QUOTE-INVOICE-001'$$,
  $$select public.convert_quotation_to_invoice('20000000-0000-4000-8000-000000000001', (select id from public.quotations where quotation_number = 'RLS-QUOTE-001'), 'IGNORED-ON-RETRY', current_date, current_date + 7)::text$$,
  'Repeated conversion returns the existing invoice instead of duplicating it'
);
select results_eq(
  $$select i.status::text, i.subtotal::numeric, i.tax::numeric, i.total::numeric, count(ii.id)::bigint from public.invoices i join public.invoice_items ii on ii.organization_id = i.organization_id and ii.invoice_id = i.id where i.invoice_number = 'RLS-QUOTE-INVOICE-001' group by i.id$$,
  $$values ('draft'::text, 2000::numeric, 180::numeric, 2180::numeric, 1::bigint)$$,
  'Converted invoice preserves quote tax, amount, and line items'
);
select results_eq($$select status::text, converted_invoice_id::text is not null from public.quotations where quotation_number = 'RLS-QUOTE-001'$$, $$values ('converted'::text, true)$$, 'Quotation links to its converted invoice');

set local request.jwt.claim.sub = '10000000-0000-4000-8000-000000000003';
select throws_ok(
  $$select public.create_quotation_with_item('20000000-0000-4000-8000-000000000001', '40000000-0000-4000-8000-000000000001', 'RLS-QUOTE-MEMBER', 'INR', 0, current_date, current_date + 14, 'Not allowed', 1, 1)$$,
  '42501', 'Finance permission required', 'Employee cannot create quotations without finance permission'
);

set local request.jwt.claim.sub = '10000000-0000-4000-8000-000000000004';
select results_eq(
  $$select count(*)::bigint from public.quotations where organization_id = '20000000-0000-4000-8000-000000000001'$$,
  $$values (0::bigint)$$,
  'Another tenant cannot read quotations or totals'
);

set local request.jwt.claim.sub = '10000000-0000-4000-8000-000000000001';

select results_eq(
  $$select count(*)::bigint from public.finance_document_templates where organization_id = '20000000-0000-4000-8000-000000000001' and document_type = 'invoice' and is_active$$,
  $$values (4::bigint)$$,
  'A workspace is provisioned with four invoice formats'
);
select results_eq(
  $$select count(*)::bigint from public.finance_document_templates where organization_id = '20000000-0000-4000-8000-000000000001' and document_type = 'quotation' and is_active$$,
  $$values (1::bigint)$$,
  'A workspace is provisioned with a quotation format'
);
select ok(public.create_invoice_from_template(
  '20000000-0000-4000-8000-000000000001', '40000000-0000-4000-8000-000000000001',
  'RLS-TEMPLATE-INVOICE-001', 'INR', 0, current_date, current_date + 7,
  'Retainer service', 1, 250,
  (select id from public.finance_document_templates where organization_id = '20000000-0000-4000-8000-000000000001' and document_type = 'invoice' and is_default)
) is not null, 'Invoice draft can be created from the selected tenant template');
select ok(public.update_invoice_draft(
  '20000000-0000-4000-8000-000000000001', (select id from public.invoices where invoice_number = 'RLS-TEMPLATE-INVOICE-001'),
  '40000000-0000-4000-8000-000000000001', 'RLS-TEMPLATE-INVOICE-EDIT-001', 'INR', 15, current_date, current_date + 14,
  '[{"group_name":"Strategy","description":"Edited consultation","quantity":2,"unit":"hours","unit_price":125},{"group_name":"Production","description":"Design assets","quantity":3,"unit":"assets","unit_price":50}]'::jsonb,
  'PO-EDIT-001', '[{"label":"Campaign","value":"Winter launch"}]'::jsonb, 'Updated notes', 'Payment due in 14 days', 'Authorized signatory'
), 'Finance owner can edit a draft invoice and its line items');
select results_eq(
  $$select i.invoice_number, i.subtotal::numeric, i.tax::numeric, i.total::numeric, i.purchase_order_number, i.document_notes, count(ii.id)::bigint from public.invoices i join public.invoice_items ii on ii.organization_id = i.organization_id and ii.invoice_id = i.id where i.invoice_number = 'RLS-TEMPLATE-INVOICE-EDIT-001' group by i.id$$,
  $$values ('RLS-TEMPLATE-INVOICE-EDIT-001'::text, 400::numeric, 15::numeric, 415::numeric, 'PO-EDIT-001'::text, 'Updated notes'::text, 2::bigint)$$,
  'Draft invoice edit recalculates totals and saves invoice-specific details'
);
select ok(public.update_invoice_draft(
  '20000000-0000-4000-8000-000000000001', (select id from public.invoices where invoice_number = 'RLS-TEMPLATE-INVOICE-EDIT-001'),
  '40000000-0000-4000-8000-000000000001', 'RLS-TEMPLATE-INVOICE-EDIT-001', 'INR', 15, current_date, current_date + 14,
  '[{"group_name":"Strategy","description":"Final one-line scope","quantity":1,"unit":"package","unit_price":50}]'::jsonb,
  'PO-EDIT-001', '[{"label":"Campaign","value":"Winter launch"}]'::jsonb, 'Updated notes', 'Payment due in 14 days', 'Authorized signatory'
), 'Finance owner can replace draft lines with a shorter line-item set');
select results_eq(
  $$select i.subtotal::numeric, i.total::numeric, count(ii.id)::bigint, min(ii.description)::text from public.invoices i join public.invoice_items ii on ii.organization_id = i.organization_id and ii.invoice_id = i.id where i.invoice_number = 'RLS-TEMPLATE-INVOICE-EDIT-001' group by i.id$$,
  $$values (50::numeric, 65::numeric, 1::bigint, 'Final one-line scope'::text)$$,
  'Replacing draft invoice lines removes stale extra rows and recalculates the total'
);
set local request.jwt.claim.sub = '10000000-0000-4000-8000-000000000003';
select throws_ok(
  $$select public.update_invoice_draft('20000000-0000-4000-8000-000000000001', (select id from public.invoices where invoice_number = 'RLS-TEMPLATE-INVOICE-EDIT-001'), '40000000-0000-4000-8000-000000000001', 'RLS-TEMPLATE-INVOICE-EDIT-001', 'INR', 15, current_date, current_date + 14, '[{"description":"Unauthorized","quantity":1,"unit_price":1}]'::jsonb, '', '[]'::jsonb, '', '', '')$$,
  '42501', 'Finance permission required', 'Employee cannot edit a draft invoice without finance permission'
);
set local request.jwt.claim.sub = '10000000-0000-4000-8000-000000000001';
select results_eq(
  $$select document_template_version, document_template_snapshot ->> 'name' from public.invoices where invoice_number = 'RLS-TEMPLATE-INVOICE-EDIT-001'$$,
  $$values (1, 'Service Retainer'::text)$$,
  'Invoice captures a versioned immutable template snapshot'
);
select throws_ok(
  $$update public.invoices set document_template_version = 99 where invoice_number = 'RLS-TEMPLATE-INVOICE-EDIT-001'$$,
  '42501', null, 'Authenticated users cannot rewrite saved invoice template snapshots'
);
select ok(public.create_finance_template_version(
  '20000000-0000-4000-8000-000000000001',
  (select id from public.finance_document_templates where organization_id = '20000000-0000-4000-8000-000000000001' and document_type = 'invoice' and is_default),
  'Service Retainer · Brand v2', '#7258D8', 'editorial', true, true, true, true, true
) is not null, 'Finance owner can create a new invoice template version');
select results_eq(
  $$select t.version, t.is_default, i.document_template_version from public.finance_document_templates t cross join public.invoices i where t.organization_id = '20000000-0000-4000-8000-000000000001' and t.document_type = 'invoice' and t.is_default and i.invoice_number = 'RLS-TEMPLATE-INVOICE-EDIT-001'$$,
  $$values (2, true, 1)$$,
  'Publishing a new default does not change existing invoice snapshots'
);
select ok(public.create_quotation_from_template(
  '20000000-0000-4000-8000-000000000001', '40000000-0000-4000-8000-000000000001',
  'RLS-TEMPLATE-QUOTE-001', 'INR', 0, current_date, current_date + 14,
  'Campaign plan', 1, 500,
  (select id from public.finance_document_templates where organization_id = '20000000-0000-4000-8000-000000000001' and document_type = 'quotation' and is_default)
) is not null, 'Quotation draft can be created from the selected tenant template');
select results_eq(
  $$select document_template_version, document_template_snapshot ->> 'name' from public.quotations where quotation_number = 'RLS-TEMPLATE-QUOTE-001'$$,
  $$values (1, 'Client Quotation'::text)$$,
  'Quotation stores its selected template version and settings snapshot'
);
select ok(public.transition_quotation('20000000-0000-4000-8000-000000000001', (select id from public.quotations where quotation_number = 'RLS-TEMPLATE-QUOTE-001'), 'send'), 'Templated quote can enter the sent state');
select ok(public.transition_quotation('20000000-0000-4000-8000-000000000001', (select id from public.quotations where quotation_number = 'RLS-TEMPLATE-QUOTE-001'), 'accept'), 'Templated quote can enter the accepted state');
select ok(public.convert_quotation_to_invoice('20000000-0000-4000-8000-000000000001', (select id from public.quotations where quotation_number = 'RLS-TEMPLATE-QUOTE-001'), 'RLS-TEMPLATE-CONVERTED-001', current_date, current_date + 7) is not null, 'Templated quotation converts to an invoice');
select results_eq(
  $$select i.document_template_version, i.document_template_snapshot ->> 'name' from public.invoices i where i.invoice_number = 'RLS-TEMPLATE-CONVERTED-001'$$,
  $$values (1, 'Client Quotation'::text)$$,
  'Converted invoice retains the quotation format snapshot'
);
set local request.jwt.claim.sub = '10000000-0000-4000-8000-000000000003';
select throws_ok(
  $$select public.create_finance_template_version('20000000-0000-4000-8000-000000000001', (select id from public.finance_document_templates where organization_id = '20000000-0000-4000-8000-000000000001' and is_default limit 1), 'Employee template', '#3474F5', 'clean', false, true, true, true, false)$$,
  '42501', 'Finance permission required', 'Employee cannot publish finance template versions'
);
set local request.jwt.claim.sub = '10000000-0000-4000-8000-000000000004';
select results_eq(
  $$select count(*)::bigint from public.finance_document_templates where organization_id = '20000000-0000-4000-8000-000000000001'$$,
  $$values (0::bigint)$$,
  'Another tenant cannot read document template names or configuration'
);

set local request.jwt.claim.sub = '10000000-0000-4000-8000-000000000001';
select ok(public.create_invoice_with_items_from_template(
  '20000000-0000-4000-8000-000000000001', '40000000-0000-4000-8000-000000000001',
  'RLS-GROUPED-INVOICE-001', 'INR', 180, current_date, current_date + 7,
  '[{"group_name":"Strategy","description":"Planning workshop","quantity":2,"unit":"hours","unit_price":100},{"group_name":"Production","description":"Campaign assets","quantity":3,"unit":"pieces","unit_price":600}]'::jsonb,
  (select id from public.finance_document_templates where organization_id = '20000000-0000-4000-8000-000000000001' and document_type = 'invoice' and is_default)
) is not null, 'Invoice draft accepts multiple grouped deliverable lines');
select results_eq(
  $$select i.subtotal::numeric, i.tax::numeric, i.total::numeric, count(ii.id)::bigint from public.invoices i join public.invoice_items ii on ii.organization_id = i.organization_id and ii.invoice_id = i.id where i.invoice_number = 'RLS-GROUPED-INVOICE-001' group by i.id$$,
  $$values (2000::numeric, 180::numeric, 2180::numeric, 2::bigint)$$,
  'Invoice totals recalculate across all grouped lines'
);
select results_eq(
  $$select group_name, description, quantity::numeric, unit, unit_price::numeric from public.invoice_items where invoice_id = (select id from public.invoices where invoice_number = 'RLS-GROUPED-INVOICE-001') order by description$$,
  $$values ('Production'::text, 'Campaign assets'::text, 3::numeric, 'pieces'::text, 600::numeric), ('Strategy'::text, 'Planning workshop'::text, 2::numeric, 'hours'::text, 100::numeric)$$,
  'Invoice stores line groups and unit labels'
);
select ok(public.create_quotation_with_items_from_template(
  '20000000-0000-4000-8000-000000000001', '40000000-0000-4000-8000-000000000001',
  'RLS-GROUPED-QUOTE-001', 'INR', 180, current_date, current_date + 14,
  '[{"group_name":"Strategy","description":"Planning workshop","quantity":2,"unit":"hours","unit_price":100},{"group_name":"Production","description":"Campaign assets","quantity":3,"unit":"pieces","unit_price":600}]'::jsonb,
  (select id from public.finance_document_templates where organization_id = '20000000-0000-4000-8000-000000000001' and document_type = 'quotation' and is_default), null
) is not null, 'Quotation draft accepts multiple grouped deliverable lines');
select ok(public.transition_quotation('20000000-0000-4000-8000-000000000001', (select id from public.quotations where quotation_number = 'RLS-GROUPED-QUOTE-001'), 'send'), 'Grouped quotation can be sent for lifecycle testing');
select ok(public.transition_quotation('20000000-0000-4000-8000-000000000001', (select id from public.quotations where quotation_number = 'RLS-GROUPED-QUOTE-001'), 'accept'), 'Grouped quotation can be accepted');
select ok(public.convert_quotation_to_invoice('20000000-0000-4000-8000-000000000001', (select id from public.quotations where quotation_number = 'RLS-GROUPED-QUOTE-001'), 'RLS-GROUPED-CONVERTED-001', current_date, current_date + 7) is not null, 'Grouped quotation converts to invoice');
select results_eq(
  $$select group_name, description, quantity::numeric, unit, unit_price::numeric from public.invoice_items where invoice_id = (select id from public.invoices where invoice_number = 'RLS-GROUPED-CONVERTED-001') order by description$$,
  $$values ('Production'::text, 'Campaign assets'::text, 3::numeric, 'pieces'::text, 600::numeric), ('Strategy'::text, 'Planning workshop'::text, 2::numeric, 'hours'::text, 100::numeric)$$,
  'Conversion preserves all grouped lines and unit labels'
);

select ok(public.create_invoice_document_from_template(
  '20000000-0000-4000-8000-000000000001', '40000000-0000-4000-8000-000000000001',
  'RLS-DOC-REFERENCE-INVOICE-001', 'INR', 0, current_date, current_date + 7,
  '[{"group_name":"Delivery","description":"Website launch","quantity":1,"unit":"project","unit_price":900}]'::jsonb,
  'PO-LG-2026-14', '[{"label":"Campaign","value":"Winter launch"},{"label":"Contact ref","value":"Client AP 27"}]'::jsonb,
  'Launch planned for the second week.', E'Payment due in 14 days.\nGST charged as applicable.', 'Authorised Signatory',
  (select id from public.finance_document_templates where organization_id = '20000000-0000-4000-8000-000000000001' and document_type = 'invoice' and is_default)
) is not null, 'Invoice creation accepts a purchase order and custom fields');
select results_eq(
  $$select purchase_order_number, custom_fields -> 0 ->> 'label', custom_fields -> 0 ->> 'value' from public.invoices where invoice_number = 'RLS-DOC-REFERENCE-INVOICE-001'$$,
  $$values ('PO-LG-2026-14'::text, 'Campaign'::text, 'Winter launch'::text)$$,
  'Invoice stores its reference and custom fields'
);
select results_eq(
  $$select document_notes, document_terms, signature_label from public.invoices where invoice_number = 'RLS-DOC-REFERENCE-INVOICE-001'$$,
  $$values ('Launch planned for the second week.'::text, E'Payment due in 14 days.\nGST charged as applicable.'::text, 'Authorised Signatory'::text)$$,
  'Invoice stores notes, ordered terms text, and signature label'
);
select ok(public.create_quotation_document_from_template(
  '20000000-0000-4000-8000-000000000001', '40000000-0000-4000-8000-000000000001',
  'RLS-DOC-REFERENCE-QUOTE-001', 'INR', 0, current_date, current_date + 14,
  '[{"group_name":"Delivery","description":"Website launch","quantity":1,"unit":"project","unit_price":900}]'::jsonb,
  'PO-LG-QUOTE-16', '[{"label":"Campaign","value":"Winter launch"}]'::jsonb,
  'Campaign starts after approval.', E'50% advance payment.\nRemaining due at delivery.', 'Founder',
  (select id from public.finance_document_templates where organization_id = '20000000-0000-4000-8000-000000000001' and document_type = 'quotation' and is_default)
) is not null, 'Quotation creation accepts a purchase order and custom fields');
select results_eq(
  $$select purchase_order_number, custom_fields -> 0 ->> 'label', custom_fields -> 0 ->> 'value' from public.quotations where quotation_number = 'RLS-DOC-REFERENCE-QUOTE-001'$$,
  $$values ('PO-LG-QUOTE-16'::text, 'Campaign'::text, 'Winter launch'::text)$$,
  'Quotation stores its reference and custom fields'
);
select results_eq(
  $$select document_notes, document_terms, signature_label from public.quotations where quotation_number = 'RLS-DOC-REFERENCE-QUOTE-001'$$,
  $$values ('Campaign starts after approval.'::text, E'50% advance payment.\nRemaining due at delivery.'::text, 'Founder'::text)$$,
  'Quotation stores notes, ordered terms text, and signature label'
);
select ok(public.update_quotation_draft(
  '20000000-0000-4000-8000-000000000001', (select id from public.quotations where quotation_number = 'RLS-DOC-REFERENCE-QUOTE-001'),
  '40000000-0000-4000-8000-000000000001', 'RLS-DOC-REFERENCE-QUOTE-001', 'INR', 150, current_date, current_date + 30,
  '[{"group_name":"Delivery","description":"Website redesign","quantity":1,"unit":"project","unit_price":1200},{"group_name":"Support","description":"Launch assistance","quantity":2,"unit":"hours","unit_price":300}]'::jsonb,
  'PO-LG-QUOTE-UPDATED', '[{"label":"Campaign","value":"Winter launch"}]'::jsonb,
  'Updated quote notes.', 'Valid for 30 days.', 'Founder'
), 'Finance owner can edit quotation draft details and line items');
select results_eq(
  $$select q.subtotal::numeric, q.tax::numeric, q.total::numeric, q.valid_until, q.purchase_order_number, count(qi.id)::bigint from public.quotations q join public.quotation_items qi on qi.organization_id = q.organization_id and qi.quotation_id = q.id where q.quotation_number = 'RLS-DOC-REFERENCE-QUOTE-001' group by q.id$$,
  $$values (1800::numeric, 150::numeric, 1950::numeric, (current_date + 30)::date, 'PO-LG-QUOTE-UPDATED'::text, 2::bigint)$$,
  'Quotation edit recalculates subtotal and total and stores its validity and reference'
);
select ok(public.update_quotation_draft(
  '20000000-0000-4000-8000-000000000001', (select id from public.quotations where quotation_number = 'RLS-DOC-REFERENCE-QUOTE-001'),
  '40000000-0000-4000-8000-000000000001', 'RLS-DOC-REFERENCE-QUOTE-001', 'INR', 150, current_date, current_date + 30,
  '[{"group_name":"Delivery","description":"Final scope","quantity":1,"unit":"project","unit_price":75}]'::jsonb,
  'PO-LG-QUOTE-UPDATED', '[{"label":"Campaign","value":"Winter launch"}]'::jsonb,
  'Updated quote notes.', 'Valid for 30 days.', 'Founder'
), 'Finance owner can replace a quotation draft with fewer line items');
select results_eq(
  $$select q.subtotal::numeric, q.total::numeric, count(qi.id)::bigint, min(qi.description)::text from public.quotations q join public.quotation_items qi on qi.organization_id = q.organization_id and qi.quotation_id = q.id where q.quotation_number = 'RLS-DOC-REFERENCE-QUOTE-001' group by q.id$$,
  $$values (75::numeric, 225::numeric, 1::bigint, 'Final scope'::text)$$,
  'Replacing quotation draft lines removes the stale rows and recalculates its total'
);
set local request.jwt.claim.sub = '10000000-0000-4000-8000-000000000003';
select throws_ok(
  $$select public.update_quotation_draft('20000000-0000-4000-8000-000000000001', (select id from public.quotations where quotation_number = 'RLS-DOC-REFERENCE-QUOTE-001'), '40000000-0000-4000-8000-000000000001', 'RLS-DOC-REFERENCE-QUOTE-001', 'INR', 0, current_date, current_date + 30, '[{"description":"Unauthorized","quantity":1,"unit_price":1}]'::jsonb, '', '[]'::jsonb, '', '', '')$$,
  '42501', 'Finance permission required', 'Employee cannot edit a quotation draft without finance permission'
);
set local request.jwt.claim.sub = '10000000-0000-4000-8000-000000000001';
select ok(public.transition_quotation('20000000-0000-4000-8000-000000000001', (select id from public.quotations where quotation_number = 'RLS-DOC-REFERENCE-QUOTE-001'), 'send'), 'Quotation with reference details can be sent');
select ok(public.transition_quotation('20000000-0000-4000-8000-000000000001', (select id from public.quotations where quotation_number = 'RLS-DOC-REFERENCE-QUOTE-001'), 'accept'), 'Quotation with reference details can be accepted');
select ok(public.convert_quotation_to_invoice('20000000-0000-4000-8000-000000000001', (select id from public.quotations where quotation_number = 'RLS-DOC-REFERENCE-QUOTE-001'), 'RLS-DOC-REFERENCE-CONVERTED-001', current_date, current_date + 7) is not null, 'Quotation carrying custom fields converts to invoice');
select results_eq(
  $$select purchase_order_number, custom_fields -> 0 ->> 'label', custom_fields -> 0 ->> 'value', document_notes, document_terms, signature_label from public.invoices where invoice_number = 'RLS-DOC-REFERENCE-CONVERTED-001'$$,
  $$values ('PO-LG-QUOTE-UPDATED'::text, 'Campaign'::text, 'Winter launch'::text, 'Updated quote notes.'::text, 'Valid for 30 days.'::text, 'Founder'::text)$$,
  'Quotation conversion carries reference and signing content to the invoice'
);
select throws_ok(
  $$update public.quotations set purchase_order_number = 'POST-ISSUE-CHANGE' where quotation_number = 'RLS-DOC-REFERENCE-QUOTE-001'$$,
  '22023', 'Document references cannot be changed after issue', 'Issued quotation references and custom fields are immutable'
);
update public.invoices set status = 'sent' where invoice_number = 'RLS-DOC-REFERENCE-CONVERTED-001';
select throws_ok(
  $$update public.invoices set document_terms = 'Changed after issue' where invoice_number = 'RLS-DOC-REFERENCE-CONVERTED-001'$$,
  '42501', 'permission denied for table invoices', 'Authenticated users cannot bypass restricted invoice column grants'
);
set local role postgres;
select throws_ok(
  $$update public.invoices set document_terms = 'Changed after issue' where invoice_number = 'RLS-DOC-REFERENCE-CONVERTED-001'$$,
  '22023', 'Document references cannot be changed after issue', 'Converted invoice terms are immutable after issue'
);
set local role authenticated;
select throws_ok(
  $$select public.create_invoice_document_from_template('20000000-0000-4000-8000-000000000001', '40000000-0000-4000-8000-000000000001', 'RLS-DOC-REFERENCE-TOO-MUCH-NOTES', 'INR', 0, current_date, current_date + 7, '[{"description":"Service","quantity":1,"unit":"unit","unit_price":1}]'::jsonb, '', '[]'::jsonb, repeat('x', 2001), '', '', (select id from public.finance_document_templates where organization_id = '20000000-0000-4000-8000-000000000001' and document_type = 'invoice' and is_default))$$,
  '22023', 'Invalid document references, fields, or terms', 'Invoice notes over the maximum length are rejected'
);
select throws_ok(
  $$select public.create_quotation_document_from_template('20000000-0000-4000-8000-000000000001', '40000000-0000-4000-8000-000000000001', 'RLS-DOC-REFERENCE-TOO-MUCH-TERMS', 'INR', 0, current_date, current_date + 7, '[{"description":"Service","quantity":1,"unit":"unit","unit_price":1}]'::jsonb, '', '[]'::jsonb, '', repeat('x', 5001), '', (select id from public.finance_document_templates where organization_id = '20000000-0000-4000-8000-000000000001' and document_type = 'quotation' and is_default))$$,
  '22023', 'Invalid document references, fields, or terms', 'Quotation terms over the maximum length are rejected'
);
select ok(not public.finance_custom_fields_valid('[{"label":"Campaign","value":"Winter launch","unexpected":"data"}]'::jsonb), 'Custom field payload rejects unexpected keys');
set local request.jwt.claim.sub = '10000000-0000-4000-8000-000000000003';
select throws_ok(
  $$select public.create_invoice_document_from_template('20000000-0000-4000-8000-000000000001', '40000000-0000-4000-8000-000000000001', 'RLS-DOC-REFERENCE-EMPLOYEE', 'INR', 0, current_date, current_date + 7, '[{"description":"Not allowed","quantity":1,"unit":"unit","unit_price":1}]'::jsonb, '', '[]'::jsonb, '', '', '')$$,
  '42501', 'Finance permission required', 'Employee cannot create invoices with references or custom fields'
);

set local request.jwt.claim.sub = '10000000-0000-4000-8000-000000000001';
select ok(public.create_recurring_invoice_schedule(
  '20000000-0000-4000-8000-000000000001',
  (select id from public.invoices where invoice_number = 'RLS-DOC-REFERENCE-INVOICE-001'),
  'monthly', current_date, null, 'RLS-RECUR'
) is not null, 'Finance owner can create a monthly draft schedule from a tenant invoice');
select results_eq(
  $$select cadence, generated_count, next_invoice_on, status from public.recurring_invoice_schedules where invoice_prefix = 'RLS-RECUR'$$,
  $$values ('monthly'::text, 0, current_date, 'active'::text)$$,
  'Recurring schedule stores its first date, cadence, and active state'
);
select results_eq(
  $$select public.generate_due_recurring_invoice_drafts('20000000-0000-4000-8000-000000000001', current_date, 10)$$,
  $$values (1)$$,
  'Running due schedules creates one draft invoice'
);
select results_eq(
  $$select i.purchase_order_number, i.custom_fields -> 0 ->> 'label', i.document_notes, i.document_terms, i.signature_label, i.subtotal::numeric, i.total::numeric
    from public.recurring_invoice_occurrences o join public.invoices i on i.organization_id = o.organization_id and i.id = o.invoice_id
    where o.schedule_id = (select id from public.recurring_invoice_schedules where invoice_prefix = 'RLS-RECUR') order by o.issue_date limit 1$$,
  $$values ('PO-LG-2026-14'::text, 'Campaign'::text, 'Launch planned for the second week.'::text, E'Payment due in 14 days.\nGST charged as applicable.'::text, 'Authorised Signatory'::text, 900::numeric, 900::numeric)$$,
  'Recurring draft preserves source invoice details and line totals'
);
select results_eq(
  $$select generated_count, next_invoice_on, status from public.recurring_invoice_schedules where invoice_prefix = 'RLS-RECUR'$$,
  $$values (1, (current_date + interval '1 month')::date, 'active'::text)$$,
  'Monthly schedule advances from its original anchor date after generation'
);
select results_eq(
  $$select public.generate_due_recurring_invoice_drafts('20000000-0000-4000-8000-000000000001', current_date, 10)$$,
  $$values (0)$$,
  'Retrying the same billing period does not create a duplicate invoice'
);
select ok(public.set_recurring_invoice_schedule_status(
  '20000000-0000-4000-8000-000000000001',
  (select id from public.recurring_invoice_schedules where invoice_prefix = 'RLS-RECUR'), 'paused'
), 'Finance owner can pause an active recurring schedule');
select results_eq(
  $$select public.generate_due_recurring_invoice_drafts('20000000-0000-4000-8000-000000000001', (current_date + interval '2 months')::date, 10)$$,
  $$values (0)$$,
  'Paused schedules do not generate invoices even when their date is due'
);
select ok(public.set_recurring_invoice_schedule_status(
  '20000000-0000-4000-8000-000000000001',
  (select id from public.recurring_invoice_schedules where invoice_prefix = 'RLS-RECUR'), 'active'
), 'Finance owner can resume a paused recurring schedule');
select results_eq(
  $$select public.generate_due_recurring_invoice_drafts('20000000-0000-4000-8000-000000000001', (current_date + interval '1 month')::date, 10)$$,
  $$values (1)$$,
  'Resumed schedule creates its next due draft'
);
select results_eq(
  $$select count(*)::bigint from public.recurring_invoice_occurrences where schedule_id = (select id from public.recurring_invoice_schedules where invoice_prefix = 'RLS-RECUR')$$,
  $$values (2::bigint)$$,
  'Each monthly period has one durable occurrence record'
);
set local request.jwt.claim.sub = '10000000-0000-4000-8000-000000000004';
select results_eq(
  $$select count(*)::bigint from public.recurring_invoice_schedules where organization_id = '20000000-0000-4000-8000-000000000001'$$,
  $$values (0::bigint)$$,
  'Another tenant cannot view recurring schedules'
);
set local request.jwt.claim.sub = '10000000-0000-4000-8000-000000000003';
select throws_ok(
  $$select public.create_recurring_invoice_schedule('20000000-0000-4000-8000-000000000001', (select id from public.invoices where invoice_number = 'RLS-DOC-REFERENCE-INVOICE-001'), 'monthly', current_date, null, 'RLS-EMP')$$,
  '42501', 'Finance permission required', 'Manager without finance permission cannot create recurring schedules'
);
set local request.jwt.claim.sub = '10000000-0000-4000-8000-000000000001';
select throws_ok(
  $$select public.create_recurring_invoice_schedule('20000000-0000-4000-8000-000000000001', (select id from public.invoices where invoice_number = 'RLS-DOC-REFERENCE-INVOICE-001'), 'monthly', current_date + 10, current_date + 5, 'RLS-BAD')$$,
  '22023', 'Invalid recurring invoice schedule', 'Recurring schedule cannot end before its first invoice date'
);

select is(public.has_org_permission('20000000-0000-4000-8000-000000000001', 'hr.documents.manage'), true,
  'Owner can manage private employee documents');
set local request.jwt.claim.sub = '10000000-0000-4000-8000-000000000003';
select is(public.has_org_permission('20000000-0000-4000-8000-000000000001', 'hr.documents.manage'), false,
  'Manager does not inherit access to private HR documents');
set local request.jwt.claim.sub = '10000000-0000-4000-8000-000000000002';
select is(public.has_org_permission('20000000-0000-4000-8000-000000000001', 'hr.documents.manage'), true,
  'HR document access is independently granted through a custom role');
set local request.jwt.claim.sub = '10000000-0000-4000-8000-000000000005';
select is(public.has_org_permission('20000000-0000-4000-8000-000000000001', 'hr.documents.manage'), false,
  'Employee cannot manage team documents');

set local request.jwt.claim.sub = '10000000-0000-4000-8000-000000000001';
select set_config('test.visible_employee_doc', public.create_employee_document(
  '20000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000005',
  'contract', 'employment-contract.pdf', 'application/pdf', 1200, true)::text, true);
select set_config('test.private_employee_doc', public.create_employee_document(
  '20000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000005',
  'identity', 'identity-card.pdf', 'application/pdf', 900, false)::text, true);
select set_config('test.hr_employee_doc', public.create_employee_document(
  '20000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000002',
  'contract', 'hr-specialist-contract.pdf', 'application/pdf', 1600, true)::text, true);
select ok(public.update_employee_document_access(
  '20000000-0000-4000-8000-000000000001', current_setting('test.visible_employee_doc')::uuid, 'tax', true
), 'HR can update an employee document category and sharing access');
select results_eq(
  $$select category::text, employee_visible from public.employee_documents where id = current_setting('test.visible_employee_doc')::uuid$$,
  $$values ('tax'::text, true)$$,
  'Employee document changes keep the sharing flag and save the selected category'
);
select is((select count(*)::integer from public.audit_logs where organization_id = '20000000-0000-4000-8000-000000000001' and entity_type = 'employee_documents' and entity_id = current_setting('test.visible_employee_doc') and action = 'update'), 1,
  'HR document access edits create an audit record');
insert into storage.objects (bucket_id, name) values
  ('employee-files', '20000000-0000-4000-8000-000000000001/10000000-0000-4000-8000-000000000005/' || current_setting('test.visible_employee_doc')),
  ('employee-files', '20000000-0000-4000-8000-000000000001/10000000-0000-4000-8000-000000000005/' || current_setting('test.private_employee_doc')),
  ('employee-files', '20000000-0000-4000-8000-000000000001/10000000-0000-4000-8000-000000000002/' || current_setting('test.hr_employee_doc'));
select results_eq(
  $$select count(*)::bigint from public.employee_documents where organization_id = '20000000-0000-4000-8000-000000000001'$$,
  $$values (3::bigint)$$,
  'Owner can list all HR documents in its organization'
);

set local role authenticated;
set local request.jwt.claim.sub = '10000000-0000-4000-8000-000000000005';
select results_eq(
  $$select count(*)::bigint from public.employee_documents where organization_id = '20000000-0000-4000-8000-000000000001'$$,
  $$values (1::bigint)$$,
  'Employee sees only their documents marked visible'
);
select results_eq(
  $$select count(*)::bigint from public.employee_documents where id = current_setting('test.private_employee_doc')::uuid$$,
  $$values (0::bigint)$$,
  'Employee cannot read an HR-only identity document'
);
select results_eq(
  $$select count(*)::bigint from public.employee_documents where id = current_setting('test.hr_employee_doc')::uuid$$,
  $$values (0::bigint)$$,
  'Employee cannot read a coworker contract'
);
select results_eq(
  $$select count(*)::bigint from storage.objects where bucket_id = 'employee-files' and name like '20000000-0000-4000-8000-000000000001/10000000-0000-4000-8000-000000000005/%'$$,
  $$values (1::bigint)$$,
  'Employee storage access is limited to their visible file'
);
select throws_ok(
  $$select public.create_employee_document('20000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000005', 'other', 'forged.pdf', 'application/pdf', 100, true)$$,
  '42501', 'HR document permission required', 'Employee cannot create HR records through the privileged RPC'
);
select throws_ok(
  $$select public.update_employee_document_access('20000000-0000-4000-8000-000000000001', current_setting('test.visible_employee_doc')::uuid, 'other', false)$$,
  '42501', 'HR document permission required', 'Employee cannot change HR document category or access'
);
set local request.jwt.claim.sub = '10000000-0000-4000-8000-000000000003';
select results_eq(
  $$select count(*)::bigint from public.employee_documents where organization_id = '20000000-0000-4000-8000-000000000001'$$,
  $$values (0::bigint)$$,
  'Manager cannot list employee documents by default'
);
set local request.jwt.claim.sub = '10000000-0000-4000-8000-000000000004';
select results_eq(
  $$select count(*)::bigint from public.employee_documents where organization_id = '20000000-0000-4000-8000-000000000001'$$,
  $$values (0::bigint)$$,
  'Different tenant cannot list employee documents'
);
set local request.jwt.claim.sub = '10000000-0000-4000-8000-000000000002';
select results_eq(
  $$select count(*)::bigint from public.employee_documents where organization_id = '20000000-0000-4000-8000-000000000001'$$,
  $$values (3::bigint)$$,
  'HR role can review all employee files in its organization'
);
select ok(public.create_employee_document(
  '20000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000005',
  'certificate', 'safety-certificate.pdf', 'application/pdf', 800, true
) is not null, 'HR role can add employee document metadata');

set local request.jwt.claim.sub = '10000000-0000-4000-8000-000000000001';
select ok(public.delete_employee_document('20000000-0000-4000-8000-000000000001', current_setting('test.visible_employee_doc')::uuid),
  'Owner can delete employee document metadata through the audited RPC');
select results_eq(
  $$select count(*)::bigint from storage.objects where bucket_id = 'employee-files' and name = '20000000-0000-4000-8000-000000000001/10000000-0000-4000-8000-000000000005/' || current_setting('test.visible_employee_doc')$$,
  $$values (0::bigint)$$,
  'Storage RLS hides an object as soon as its document record is removed'
);
select ok(exists (
  select 1 from public.audit_logs where organization_id = '20000000-0000-4000-8000-000000000001'
    and entity_type = 'employee_documents' and entity_id = current_setting('test.visible_employee_doc') and action = 'delete'
), 'Document deletion is audited without storing file contents');

set local request.jwt.claim.sub = '10000000-0000-4000-8000-000000000004';
select throws_ok(
  $$select public.disconnect_slack_integration('20000000-0000-4000-8000-000000000001', '73000000-0000-4000-8000-000000000001')$$,
  '42501', 'Workspace permission required', 'A different-tenant owner cannot disconnect this Slack connection'
);
set local request.jwt.claim.sub = '10000000-0000-4000-8000-000000000001';
select ok(public.disconnect_slack_integration('20000000-0000-4000-8000-000000000001', '73000000-0000-4000-8000-000000000001'),
  'Tenant owner can disconnect Slack through the permission-checked RPC');
select results_eq(
  $$select status::text, external_account_id::text, secret_reference::text, cardinality(scopes)::integer from public.integrations where id = '73000000-0000-4000-8000-000000000001'$$,
  $$values ('disconnected'::text, null::text, null::text, 0::integer)$$,
  'Disconnect clears the provider identity, granted scopes, and secret reference'
);
set local role postgres;
select results_eq(
  $$select count(*)::bigint from public.integration_secrets where integration_id = '73000000-0000-4000-8000-000000000001'$$,
  $$values (0::bigint)$$,
  'Disconnect deletes the encrypted provider credentials'
);
set local role authenticated;
select ok(exists (
  select 1 from public.audit_logs where organization_id = '20000000-0000-4000-8000-000000000001'
    and entity_type = 'integrations' and entity_id = '73000000-0000-4000-8000-000000000001' and action = 'update'
), 'Slack disconnect is recorded in the tenant audit log');

set local request.jwt.claim.sub = '10000000-0000-4000-8000-000000000001';
select lives_ok($$insert into public.organization_billing_profiles
  (organization_id, legal_name, address, gstin, pan, email, phone, bank_name, account_holder, account_number, ifsc, upi_id, payment_instructions)
  values ('20000000-0000-4000-8000-000000000001', 'Let’s Go Digitals Pvt Ltd', 'Ahmedabad, Gujarat', '24ABCDE1234F1Z5', 'ABCDE1234F', 'billing@example.test', '+91 12345 67890', 'Test Bank', 'Let’s Go Digitals', 'TEST-ACCOUNT-009', 'TEST0000123', 'billing@example.test', 'Include invoice number')
  on conflict (organization_id) do update set legal_name = excluded.legal_name, address = excluded.address,
    gstin = excluded.gstin, pan = excluded.pan, email = excluded.email, phone = excluded.phone,
    bank_name = excluded.bank_name, account_holder = excluded.account_holder, account_number = excluded.account_number,
    ifsc = excluded.ifsc, upi_id = excluded.upi_id, payment_instructions = excluded.payment_instructions$$,
  'Finance owner can create a private organization billing profile');
select lives_ok($$insert into public.client_billing_profiles (organization_id, client_id, billing_name, address, gstin, email)
  values ('20000000-0000-4000-8000-000000000001', '40000000-0000-4000-8000-000000000001', 'RLS Client Billing Ltd', 'Surat, Gujarat', '24CLIENT1234F1Z5', 'ap@example.test')$$,
  'Finance owner can create a private client billing profile');
select results_eq($$select count(*)::bigint from public.organization_billing_profiles where organization_id = '20000000-0000-4000-8000-000000000001'$$,
  $$values (1::bigint)$$, 'Finance owner can read its organization billing profile');
select ok(exists (select 1 from public.audit_logs where organization_id = '20000000-0000-4000-8000-000000000001'
  and entity_type = 'organization_billing_profiles' and changes::text like '%account_number%'
  and changes::text not like '%TEST-ACCOUNT-009%'), 'Billing profile edits are audited by changed field without recording bank values');
set local request.jwt.claim.sub = '10000000-0000-4000-8000-000000000002';
select results_eq($$select count(*)::bigint from public.organization_billing_profiles where organization_id = '20000000-0000-4000-8000-000000000001'$$,
  $$values (0::bigint)$$, 'Non-finance member cannot read bank or tax profile data');
select results_eq($$select count(*)::bigint from public.client_billing_profiles where organization_id = '20000000-0000-4000-8000-000000000001'$$,
  $$values (0::bigint)$$, 'Non-finance member cannot read client tax profile data');
select results_eq($$select count(*)::bigint from public.invoices where organization_id = '20000000-0000-4000-8000-000000000001'$$,
  $$values (0::bigint)$$, 'Non-finance member cannot read invoice party snapshots');
select results_eq($$select count(*)::bigint from public.quotations where organization_id = '20000000-0000-4000-8000-000000000001'$$,
  $$values (0::bigint)$$, 'Non-finance member cannot read quotation party snapshots');
select results_eq($$select
  (select count(*)::bigint from public.invoice_items where organization_id = '20000000-0000-4000-8000-000000000001'),
  (select count(*)::bigint from public.invoice_payments where organization_id = '20000000-0000-4000-8000-000000000001'),
  (select count(*)::bigint from public.invoice_credits where organization_id = '20000000-0000-4000-8000-000000000001'),
  (select count(*)::bigint from public.invoice_refunds where organization_id = '20000000-0000-4000-8000-000000000001'),
  (select count(*)::bigint from public.quotation_items where organization_id = '20000000-0000-4000-8000-000000000001')$$,
  $$values (0::bigint, 0::bigint, 0::bigint, 0::bigint, 0::bigint)$$,
  'Non-finance member cannot read finance line items or ledger records');
select results_eq($$select count(*)::bigint from public.expenses where organization_id = '20000000-0000-4000-8000-000000000001'$$,
  $$values (0::bigint)$$, 'Non-finance member cannot read organization expenses');

set local request.jwt.claim.sub = '10000000-0000-4000-8000-000000000001';
select set_config('test.billing_invoice_id', public.create_invoice_document_from_template(
  '20000000-0000-4000-8000-000000000001', '40000000-0000-4000-8000-000000000001', 'RLS-BILLING-SNAPSHOT-001', 'INR', 0,
  current_date, current_date + 7, '[{"description":"Profile snapshot service","quantity":1,"unit":"unit","unit_price":100}]'::jsonb,
  '', '[]'::jsonb, '', '', 'Authorised signatory', null
)::text, true);
select results_eq($$select seller_details_snapshot ->> 'account_number', buyer_details_snapshot ->> 'gstin'
  from public.invoices where id = current_setting('test.billing_invoice_id')::uuid$$,
  $$values ('TEST-ACCOUNT-009'::text, '24CLIENT1234F1Z5'::text)$$,
  'New draft invoice captures seller bank details and the selected client GSTIN');
select ok(not exists (select 1 from public.audit_logs where entity_type = 'invoices'
  and entity_id = current_setting('test.billing_invoice_id') and changes::text like '%TEST-ACCOUNT-009%'),
  'Generic invoice audit payload excludes private bank account snapshots');
set local role postgres;
select throws_ok($$update public.invoices set status = 'sent',
  seller_details_snapshot = jsonb_set(seller_details_snapshot, '{account_number}', '"CHANGED"')
  where id = current_setting('test.billing_invoice_id')::uuid$$,
  '22023', 'Issued document billing details cannot be changed', 'Issuing a document cannot replace its captured billing details');
set local role authenticated;
select set_config('test.billing_quote_id', public.create_quotation_document_from_template(
  '20000000-0000-4000-8000-000000000001', '40000000-0000-4000-8000-000000000001', 'RLS-BILLING-QUOTE-001', 'INR', 0,
  current_date, current_date + 14, '[{"description":"Quoted service","quantity":1,"unit":"unit","unit_price":100}]'::jsonb,
  '', '[]'::jsonb, '', '', 'Authorised signatory', null
)::text, true);
select ok(public.transition_quotation('20000000-0000-4000-8000-000000000001', current_setting('test.billing_quote_id')::uuid, 'send'),
  'Billing profile quotation can be sent');
select ok(public.transition_quotation('20000000-0000-4000-8000-000000000001', current_setting('test.billing_quote_id')::uuid, 'accept'),
  'Billing profile quotation can be accepted');
select set_config('test.billing_converted_invoice_id', public.convert_quotation_to_invoice(
  '20000000-0000-4000-8000-000000000001', current_setting('test.billing_quote_id')::uuid,
  'RLS-BILLING-CONVERTED-001', current_date, current_date + 7
)::text, true);
select results_eq($$select seller_details_snapshot ->> 'account_number', buyer_details_snapshot ->> 'gstin'
  from public.invoices where id = current_setting('test.billing_converted_invoice_id')::uuid$$,
  $$values ('TEST-ACCOUNT-009'::text, '24CLIENT1234F1Z5'::text)$$,
  'Quote conversion preserves the original party snapshots');

set local request.jwt.claim.sub = '10000000-0000-4000-8000-000000000001';
set local request.jwt.claim.role = 'authenticated';
select results_eq($$select public.save_leave_accrual_policy(
  '20000000-0000-4000-8000-000000000001', 2026, 'Annual', 12, 'monthly', '2026-01-01', true)$$,
  $$values (true)$$, 'HR can save a tenant-scoped monthly leave accrual policy');
select ok(not has_function_privilege('authenticated', 'public.process_leave_accruals(date,integer)', 'EXECUTE'),
  'Authenticated users cannot run the leave accrual worker');
set local role postgres;
set local request.jwt.claim.role = 'service_role';
select results_eq($$select public.process_leave_accruals('2026-04-01', 500)$$,
  $$values (15)$$, 'Service worker posts three completed monthly periods for five active tenant employees');
select results_eq($$select accrued_days::numeric from public.leave_balances
  where organization_id = '20000000-0000-4000-8000-000000000001'
    and member_id = '10000000-0000-4000-8000-000000000001' and leave_year = 2026 and leave_type = 'Annual'$$,
  $$values (3::numeric)$$, 'Monthly accrual is reflected in the employee leave balance');
select results_eq($$select count(*)::integer from public.leave_accrual_events
  where organization_id = '20000000-0000-4000-8000-000000000001' and leave_year = 2026 and leave_type = 'Annual'$$,
  $$values (15)$$, 'Each active employee and completed accrual period has one event');
select results_eq($$select public.process_leave_accruals('2026-04-01', 500)$$,
  $$values (0)$$, 'Retrying the same accrual worker window creates no duplicate events or balance');
set local role authenticated;
set local request.jwt.claim.sub = '10000000-0000-4000-8000-000000000005';
set local request.jwt.claim.role = 'authenticated';
select results_eq($$select count(*)::integer from public.leave_accrual_events
  where organization_id = '20000000-0000-4000-8000-000000000001'$$,
  $$values (3)$$, 'Employee can read only their own leave accrual event history');
select results_eq($$select count(*)::integer from public.leave_balances
  where organization_id = '20000000-0000-4000-8000-000000000001'
    and leave_year = 2026 and leave_type = 'Annual'$$,
  $$values (1)$$, 'Employee can read only their own accrued Annual 2026 balance');
set local request.jwt.claim.sub = '10000000-0000-4000-8000-000000000001';
set local request.jwt.claim.role = 'authenticated';
set local role postgres;
select throws_ok($$select public.save_leave_accrual_policy(
  '20000000-0000-4000-8000-000000000001', 2026, 'Annual', 15, 'monthly', '2026-01-01', true)$$,
  '22023', 'Accrual policy terms are locked after the first accrual; only pause or resume is allowed',
  'HR cannot retroactively change terms after accrual has posted');
select results_eq($$select public.save_leave_accrual_policy(
  '20000000-0000-4000-8000-000000000001', 2026, 'Annual', 12, 'monthly', '2026-01-01', false)$$,
  $$values (true)$$, 'HR can pause an accrued policy without changing its locked terms');

set local role authenticated;
set local request.jwt.claim.sub = '10000000-0000-4000-8000-000000000003';
set local request.jwt.claim.role = 'authenticated';
select set_config('test.kpi_template_id', '72000000-0000-4000-8000-000000000001', true);
insert into public.organization_kpi_templates (
  id, organization_id, department, title, definition, source, unit, default_target
) values (
  current_setting('test.kpi_template_id')::uuid, '20000000-0000-4000-8000-000000000001', 'Concept', 'Qualified briefs delivered',
  'Count briefs accepted by the creative director with all required sections complete.',
  'Monthly creative review register', 'count', 12
);
select results_eq($$select department::text, unit::text, default_target::numeric
  from public.organization_kpi_templates where id = current_setting('test.kpi_template_id')::uuid$$,
  $$values ('Concept'::text, 'count'::text, 12::numeric)$$,
  'Performance manager creates a tenant-scoped department KPI definition');
set local role postgres;
select is((select count(*)::integer from public.audit_logs
  where organization_id = '20000000-0000-4000-8000-000000000001'
    and entity_type = 'organization_kpi_templates'
    and entity_id = current_setting('test.kpi_template_id')), 1,
  'KPI template creation is audited');
set local role authenticated;

set local request.jwt.claim.sub = '10000000-0000-4000-8000-000000000005';
select results_eq($$select count(*)::integer from public.organization_kpi_templates
  where organization_id = '20000000-0000-4000-8000-000000000001'$$,
  $$values (1)$$, 'Same-tenant employee can read active KPI templates');
select throws_ok($$insert into public.organization_kpi_templates (
  organization_id, department, title, definition, source, unit, default_target
) values ('20000000-0000-4000-8000-000000000001', 'Production', 'Employee-created',
  'This template is unauthorized.', 'Test register', 'count', 1)$$,
  '42501', null, 'Employee cannot create organization KPI templates');

set local request.jwt.claim.sub = '10000000-0000-4000-8000-000000000004';
select results_eq($$select count(*)::integer from public.organization_kpi_templates
  where organization_id = '20000000-0000-4000-8000-000000000001'$$,
  $$values (0)$$, 'Other tenant cannot read KPI templates');

set local request.jwt.claim.sub = '10000000-0000-4000-8000-000000000003';
update public.organization_kpi_templates set definition = 'Count accepted briefs with all approved sections.',
  default_target = 14, updated_by = auth.uid()
where id = current_setting('test.kpi_template_id')::uuid;
select results_eq($$select definition::text, default_target::numeric
  from public.organization_kpi_templates where id = current_setting('test.kpi_template_id')::uuid$$,
  $$values ('Count accepted briefs with all approved sections.'::text, 14::numeric)$$,
  'Performance manager can update a KPI definition and target');
set local role postgres;
select is((select count(*)::integer from public.audit_logs
  where organization_id = '20000000-0000-4000-8000-000000000001'
    and entity_type = 'organization_kpi_templates'
    and entity_id = current_setting('test.kpi_template_id')), 2,
  'KPI template edits create a second audit event');
set local role authenticated;

set local request.jwt.claim.sub = '10000000-0000-4000-8000-000000000005';
update public.organization_kpi_templates set title = 'Unauthorized employee edit', updated_by = auth.uid()
where id = current_setting('test.kpi_template_id')::uuid;
select is((select count(*)::integer from public.organization_kpi_templates
  where id = current_setting('test.kpi_template_id')::uuid and title = 'Qualified briefs delivered'), 1,
  'Employee cannot modify organization KPI templates');

set local request.jwt.claim.sub = '10000000-0000-4000-8000-000000000003';
update public.organization_kpi_templates set active = false, updated_by = auth.uid()
where id = current_setting('test.kpi_template_id')::uuid;
set local request.jwt.claim.sub = '10000000-0000-4000-8000-000000000005';
select results_eq($$select count(*)::integer from public.organization_kpi_templates
  where organization_id = '20000000-0000-4000-8000-000000000001'$$,
  $$values (0)$$, 'Deactivated KPI templates are hidden from employee assignment');
set local request.jwt.claim.sub = '10000000-0000-4000-8000-000000000003';
select results_eq($$select count(*)::integer from public.organization_kpi_templates
  where id = current_setting('test.kpi_template_id')::uuid and not active$$,
  $$values (1)$$, 'Performance manager retains access to deactivated template definitions');

select ok(not has_column_privilege('anon', 'public.org_members', 'email_task_assignment_notifications', 'UPDATE'),
  'Anonymous users cannot change task email preferences');
select ok(has_column_privilege('authenticated', 'public.org_members', 'email_task_assignment_notifications', 'UPDATE'),
  'Authenticated users can update the task email preference column');
select ok(not has_function_privilege('authenticated', 'public.guard_task_email_preference_update()', 'EXECUTE'),
  'The membership preference guard is not directly callable through the data API');
select ok(not has_function_privilege('anon', 'public.claim_task_assignment_emails(integer)', 'EXECUTE'),
  'Anonymous users cannot claim task assignment emails');
select ok(not has_function_privilege('authenticated', 'public.claim_task_assignment_emails(integer)', 'EXECUTE'),
  'Workspace users cannot claim task assignment emails');
select ok(has_function_privilege('service_role', 'public.claim_task_assignment_emails(integer)', 'EXECUTE'),
  'Only the trusted worker role can claim task assignment emails');
select ok(not has_function_privilege('authenticated', 'public.finish_task_assignment_email(uuid,boolean,text,text)', 'EXECUTE'),
  'Workspace users cannot finalize task assignment emails');
select ok(has_function_privilege('service_role', 'public.finish_task_assignment_email(uuid,boolean,text,text)', 'EXECUTE'),
  'The trusted worker role can finalize task assignment emails');
select ok(not has_table_privilege('anon', 'public.task_assignment_email_outbox', 'SELECT'),
  'Anonymous users cannot read the private task email outbox');
select ok(not has_table_privilege('authenticated', 'public.task_assignment_email_outbox', 'SELECT'),
  'Workspace users cannot read the private task email outbox');
select ok(has_table_privilege('service_role', 'public.task_assignment_email_outbox', 'SELECT'),
  'The trusted worker role can access the private task email outbox');
select ok((select email_task_assignment_notifications from public.org_members
  where organization_id = '20000000-0000-4000-8000-000000000001'
    and user_id = '10000000-0000-4000-8000-000000000005'),
  'Task assignment email notifications default to enabled for employees');

set local role postgres;
with new_task as (
  insert into public.tasks (organization_id, title, created_by)
  values ('20000000-0000-4000-8000-000000000001', 'Assignment email test', '10000000-0000-4000-8000-000000000001')
  returning id
)
select set_config('test.assignment_email_task_id', id::text, true) from new_task;
update public.tasks set assignee_id = '10000000-0000-4000-8000-000000000005'
where id = current_setting('test.assignment_email_task_id')::uuid;
select is((select count(*)::integer from public.task_assignment_email_outbox
  where task_id = current_setting('test.assignment_email_task_id')::uuid), 1,
  'Assigning a task queues one employee email');
select is((select recipient_email::text from public.task_assignment_email_outbox
  where task_id = current_setting('test.assignment_email_task_id')::uuid),
  'rls-employee@example.test', 'Assignment email uses the active member auth email');

set local role authenticated;
set local request.jwt.claim.sub = '10000000-0000-4000-8000-000000000005';
select results_eq($$update public.org_members set email_task_assignment_notifications = false
  where organization_id = '20000000-0000-4000-8000-000000000001'
    and user_id = auth.uid() and status = 'active'
  returning email_task_assignment_notifications$$,
  $$values (false)$$, 'An employee can disable their own assignment emails');
select throws_ok($$update public.org_members set role = 'owner'
  where organization_id = '20000000-0000-4000-8000-000000000001'
    and user_id = auth.uid()$$,
  '42501', 'Only task notification preference may be updated',
  'An employee cannot change their own role while updating notification preferences');
set local role postgres;
select ok(not (select email_task_assignment_notifications from public.org_members
  where organization_id = '20000000-0000-4000-8000-000000000001'
    and user_id = '10000000-0000-4000-8000-000000000005'),
  'The employee preference is stored on their own workspace membership');
with new_task as (
  insert into public.tasks (organization_id, title, assignee_id, created_by)
  values ('20000000-0000-4000-8000-000000000001', 'Opted out assignment', '10000000-0000-4000-8000-000000000005', '10000000-0000-4000-8000-000000000001')
  returning id
)
select is((select count(*)::integer from public.task_assignment_email_outbox
  where task_id = (select id from new_task)), 0,
  'Opted-out employees do not get a new assignment email queued');
set local role authenticated;
set local request.jwt.claim.sub = '10000000-0000-4000-8000-000000000005';
select results_eq(
  $$with changed as (
    update public.org_members set email_task_assignment_notifications = false
    where organization_id = '20000000-0000-4000-8000-000000000002'
      and user_id = auth.uid() returning user_id
  ) select count(*)::integer from changed$$,
  $$values (0::integer)$$,
  'An employee cannot update a task email preference in another tenant');
set local role postgres;
select ok((select relrowsecurity from pg_catalog.pg_class where oid = 'public.task_assignment_email_outbox'::regclass),
  'The task assignment outbox enforces row-level security');

select ok(not exists (
  select 1
  from pg_catalog.pg_class c
  join pg_catalog.pg_namespace n on n.oid = c.relnamespace
  join pg_catalog.pg_attribute a on a.attrelid = c.oid
  where n.nspname = 'public'
    and c.relkind in ('r', 'p')
    and a.attname = 'organization_id'
    and a.attnum > 0
    and not a.attisdropped
    and not c.relrowsecurity
), 'Every organization-owned public table enforces row-level security');

select ok(not exists (
  select 1
  from pg_catalog.pg_constraint constraint_row
  join pg_catalog.pg_class source_table on source_table.oid = constraint_row.conrelid
  join pg_catalog.pg_namespace source_ns on source_ns.oid = source_table.relnamespace
  where constraint_row.contype = 'f'
    and source_ns.nspname = 'public'
    and not exists (
      select 1
      from pg_catalog.pg_index existing_index
      join pg_catalog.pg_class index_relation on index_relation.oid = existing_index.indexrelid
      join pg_catalog.pg_am index_method on index_method.oid = index_relation.relam
      where existing_index.indrelid = constraint_row.conrelid
        and existing_index.indisvalid
        and existing_index.indisready
        and existing_index.indpred is null
        and existing_index.indexprs is null
        and index_method.amname = 'btree'
        and existing_index.indnkeyatts >= cardinality(constraint_row.conkey)
        and (
          select array_agg(index_key.attnum::smallint order by index_key.ordinality)
          from unnest(existing_index.indkey) with ordinality as index_key(attnum, ordinality)
          where index_key.ordinality <= cardinality(constraint_row.conkey)
        ) = constraint_row.conkey
    )
), 'Every public foreign key has a valid leading-column btree index');

select * from finish();
rollback;
