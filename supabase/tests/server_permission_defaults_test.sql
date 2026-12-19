begin;
select plan(3);
insert into auth.users (id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,raw_user_meta_data,created_at,updated_at)
values ('51000000-0000-4000-8000-000000000001','authenticated','authenticated','permission-manager@example.test','',now(),'{}','{}',now(),now());
insert into public.organizations (id,name,slug)
values ('52000000-0000-4000-8000-000000000001','Permission test','permission-defaults-test');
insert into public.org_members (organization_id,user_id,role,status,joined_at)
values ('52000000-0000-4000-8000-000000000001','51000000-0000-4000-8000-000000000001','manager','active',now());
set local request.jwt.claim.sub = '51000000-0000-4000-8000-000000000001';
select ok(public.has_org_permission_for_user('52000000-0000-4000-8000-000000000001','51000000-0000-4000-8000-000000000001','workspace.write'), 'Manager retains workspace access');
select ok(not public.has_org_permission_for_user('52000000-0000-4000-8000-000000000001','51000000-0000-4000-8000-000000000001','hr.payroll.manage'), 'Manager cannot implicitly manage payroll');
select ok((select bool_and(public.has_org_permission_for_user('52000000-0000-4000-8000-000000000001','51000000-0000-4000-8000-000000000001',key)
  = public.has_org_permission('52000000-0000-4000-8000-000000000001',key))
  from unnest(array['workspace.write','organization.manage','finance.manage','members.manage','hr.leave.manage','hr.attendance.manage','hr.payroll.manage','hr.documents.manage']) as key),
  'Server and caller permission defaults agree');
select * from finish();
rollback;
