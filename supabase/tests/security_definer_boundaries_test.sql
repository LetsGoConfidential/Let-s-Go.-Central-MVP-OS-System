begin;
select plan(3);

select is(
  (select count(*)::integer from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.prosecdef and has_function_privilege('anon', p.oid, 'EXECUTE')),
  0, 'Anonymous callers cannot execute public security-definer functions'
);

select is(
  (select count(*)::integer from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.prosecdef
     and not exists (select 1 from unnest(coalesce(p.proconfig, array[]::text[])) c where c like 'search_path=%')),
  0, 'Public security-definer functions have a fixed search path'
);

select ok(
  not has_function_privilege('authenticated', 'public.claim_task_assignment_emails(integer)', 'EXECUTE'),
  'Authenticated clients cannot claim notification worker messages'
);

select * from finish();
rollback;
