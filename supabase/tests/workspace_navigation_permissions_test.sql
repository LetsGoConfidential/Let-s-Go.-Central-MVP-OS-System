begin;
select plan(8);
select ok(not has_function_privilege('anon', 'public.my_workspace_navigation_permissions(uuid)', 'EXECUTE'), 'Anonymous users cannot read navigation permissions');
select ok(has_function_privilege('authenticated', 'public.my_workspace_navigation_permissions(uuid)', 'EXECUTE'), 'Authenticated users can read their permissions');
select ok(not (select prosecdef from pg_proc where oid = 'public.my_workspace_navigation_permissions(uuid)'::regprocedure), 'Navigation runs with caller privileges');

insert into auth.users (id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,raw_user_meta_data,created_at,updated_at) values
 ('41000000-0000-4000-8000-000000000001','authenticated','authenticated','nav-owner@example.test','',now(),'{}','{}',now(),now()),
 ('41000000-0000-4000-8000-000000000002','authenticated','authenticated','nav-member@example.test','',now(),'{}','{}',now(),now());
insert into public.organizations (id,name,slug) values
 ('42000000-0000-4000-8000-000000000001','Navigation A','navigation-test-a'),
 ('42000000-0000-4000-8000-000000000002','Navigation B','navigation-test-b');
insert into public.org_members (organization_id,user_id,role,status,joined_at) values
 ('42000000-0000-4000-8000-000000000001','41000000-0000-4000-8000-000000000001','owner','active',now()),
 ('42000000-0000-4000-8000-000000000001','41000000-0000-4000-8000-000000000002','member','active',now());
insert into public.roles (id,organization_id,name,permissions) values
 ('43000000-0000-4000-8000-000000000001','42000000-0000-4000-8000-000000000001','Task access','{"tasks.self.update":true}');
insert into public.role_assignments (organization_id,user_id,role_id) values
 ('42000000-0000-4000-8000-000000000001','41000000-0000-4000-8000-000000000002','43000000-0000-4000-8000-000000000001');

set local role authenticated;
set local request.jwt.claim.sub = '41000000-0000-4000-8000-000000000001';
select is(public.my_workspace_navigation_permissions('42000000-0000-4000-8000-000000000001')->>'finance.manage', 'true', 'Owner sees finance');
select is((select count(*)::integer from jsonb_object_keys(public.my_workspace_navigation_permissions('42000000-0000-4000-8000-000000000001'))), 9, 'All navigation keys are returned');
select is(public.my_workspace_navigation_permissions('42000000-0000-4000-8000-000000000002')->>'workspace.write', 'false', 'Owner has no access to another tenant');
set local request.jwt.claim.sub = '41000000-0000-4000-8000-000000000002';
select is(public.my_workspace_navigation_permissions('42000000-0000-4000-8000-000000000001')->>'finance.manage', 'false', 'Member cannot see finance');
select is(public.my_workspace_navigation_permissions('42000000-0000-4000-8000-000000000001')->>'tasks.self.update', 'true', 'Custom role grants are respected');
reset role;
select * from finish();
rollback;
