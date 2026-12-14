create or replace function public.log_payroll_export(target_org uuid, target_run uuid)
returns boolean language plpgsql security definer set search_path = '' as $$
declare run_start date; run_end date; run_status text;
begin
  if auth.uid() is null or not public.has_org_permission(target_org, 'hr.payroll.manage') then
    raise exception 'Payroll export access is required' using errcode = '42501';
  end if;

  select r.period_start, r.period_end, r.status::text
  into run_start, run_end, run_status
  from public.payroll_runs r
  where r.organization_id = target_org and r.id = target_run;
  if not found or run_status not in ('approved', 'paid') then
    raise exception 'Only approved or paid payroll runs can be exported' using errcode = '22023';
  end if;

  insert into public.audit_logs (organization_id, actor_id, action, entity_type, entity_id, changes)
  values (target_org, auth.uid(), 'export', 'payroll_runs', target_run::text,
    jsonb_build_object('format', 'csv', 'period_start', run_start, 'period_end', run_end, 'status', run_status));
  return true;
end;
$$;
revoke all on function public.log_payroll_export(uuid, uuid) from public, anon;
grant execute on function public.log_payroll_export(uuid, uuid) to authenticated;
