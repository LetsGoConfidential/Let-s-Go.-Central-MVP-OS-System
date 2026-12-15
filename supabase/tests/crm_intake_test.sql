begin;
select plan(12);

select ok(not has_function_privilege('anon', 'public.import_crm_lead(uuid,text,text,text,text,text,text)', 'EXECUTE'), 'Anonymous callers cannot import leads');
select ok(not has_table_privilege('authenticated', 'public.crm_lead_import_receipts', 'SELECT'), 'Receipts are private');
select ok((select relrowsecurity from pg_class where oid = 'public.crm_lead_import_receipts'::regclass), 'Receipts have RLS enabled');

insert into auth.users (id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,raw_user_meta_data,created_at,updated_at) values
 ('31000000-0000-4000-8000-000000000001','authenticated','authenticated','crm-sales@example.test','',now(),'{}','{}',now(),now()),
 ('31000000-0000-4000-8000-000000000002','authenticated','authenticated','crm-member@example.test','',now(),'{}','{}',now(),now());
insert into public.organizations (id,name,slug) values
 ('32000000-0000-4000-8000-000000000001','CRM test A','crm-test-a'),
 ('32000000-0000-4000-8000-000000000002','CRM test B','crm-test-b');
insert into public.org_members (organization_id,user_id,role,status,joined_at) values
 ('32000000-0000-4000-8000-000000000001','31000000-0000-4000-8000-000000000001','member','active',now()),
 ('32000000-0000-4000-8000-000000000001','31000000-0000-4000-8000-000000000002','member','active',now());
insert into public.roles (id,organization_id,name,permissions) values
 ('33000000-0000-4000-8000-000000000001','32000000-0000-4000-8000-000000000001','CRM sales','{"sales.manage_own":true}');
insert into public.role_assignments (organization_id,user_id,role_id) values
 ('32000000-0000-4000-8000-000000000001','31000000-0000-4000-8000-000000000001','33000000-0000-4000-8000-000000000001');

set local role authenticated;
set local request.jwt.claim.sub = '31000000-0000-4000-8000-000000000001';
select lives_ok($q$select public.import_crm_lead('32000000-0000-4000-8000-000000000001','event-0001','Example Co','Alex','alex@example.test',null,null)$q$, 'Sales member can import a lead');
select is(public.import_crm_lead('32000000-0000-4000-8000-000000000001','event-0001','Example Co','Alex','alex@example.test',null,null),
  public.import_crm_lead('32000000-0000-4000-8000-000000000001','event-0001','Example Co','Alex','alex@example.test',null,null), 'Retries return the same lead');
select throws_ok($q$select public.import_crm_lead('32000000-0000-4000-8000-000000000001','event-0001','Changed Co',null,null,null,null)$q$, '23505', 'Request key already used with different data', 'Changed payload cannot reuse a key');
select throws_ok($q$select public.import_crm_lead('32000000-0000-4000-8000-000000000002','event-0002','Other Co',null,null,null,null)$q$, '42501', 'Sales permission required', 'Sales member cannot import into another tenant');
select throws_ok($q$select public.import_crm_lead('32000000-0000-4000-8000-000000000001','bad','Example Co',null,null,null,null)$q$, '22023', 'Invalid lead details', 'Invalid retry keys are rejected');
set local request.jwt.claim.sub = '31000000-0000-4000-8000-000000000002';
select throws_ok($q$select public.import_crm_lead('32000000-0000-4000-8000-000000000001','event-0003','Example Co',null,null,null,null)$q$, '42501', 'Sales permission required', 'Ordinary members cannot import');
reset role;
select is((select count(*)::integer from public.leads where organization_id='32000000-0000-4000-8000-000000000001'), 1, 'Retry creates only one lead');
select is((select owner_id from public.leads where organization_id='32000000-0000-4000-8000-000000000001'), '31000000-0000-4000-8000-000000000001'::uuid, 'Lead belongs to the integration user');
select is((select count(*)::integer from public.audit_logs where organization_id='32000000-0000-4000-8000-000000000001' and entity_type='leads' and action='insert'), 1, 'Lead creation is audited once');
select * from finish();
rollback;
