create or replace function public.run_task_automation(target_org uuid, rule_id uuid, request_key text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  run_id uuid;
begin
  if auth.uid() is null or not public.has_org_permission(target_org, 'workspace.write') then
    raise exception 'Workspace permission required';
  end if;

  run_id := public.create_automation_run(target_org, rule_id, request_key);
  perform public.perform_automation_attempt(target_org, run_id, request_key);
  return run_id;
end;
$$;

create or replace function public.retry_automation_run(target_org uuid, run_id uuid, request_key text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null or not public.has_org_permission(target_org, 'workspace.write') then
    raise exception 'Workspace permission required';
  end if;

  return public.perform_automation_attempt(target_org, run_id, request_key);
end;
$$;
