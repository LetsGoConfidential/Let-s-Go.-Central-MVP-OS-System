
-- Summary RPCs return cross-department activity and workload. Keep their
-- existing member-scoped implementations private and expose permission-gated
-- wrappers, matching the finance reporting pattern.
alter function public.report_summary(uuid, integer) set schema app_private;
alter function public.report_team_workload(uuid) set schema app_private;

alter function app_private.report_summary(uuid, integer) rename to report_summary_unchecked;
alter function app_private.report_team_workload(uuid) rename to report_team_workload_unchecked;

revoke all on function app_private.report_summary_unchecked(uuid, integer) from public, anon, authenticated;
revoke all on function app_private.report_team_workload_unchecked(uuid) from public, anon, authenticated;

create function public.report_summary(target_org uuid, days_back integer default 90)
returns table (
  period_start date,
  open_leads bigint,
  won_leads bigint,
  lost_leads bigint,
  active_clients bigint,
  healthy_clients bigint,
  needs_attention_clients bigint,
  at_risk_clients bigint,
  churned_clients bigint,
  completed_tasks_in_period bigint,
  completed_tasks_with_due_date bigint,
  on_time_tasks_in_period bigint,
  open_tasks bigint,
  blocked_tasks bigint,
  active_internal_members bigint
)
language plpgsql stable security definer set search_path = '' as $$
begin
  if auth.uid() is null or not public.has_org_permission(target_org, 'workspace.write') then
    raise exception 'Workspace reporting permission required' using errcode = '42501';
  end if;
  return query select * from app_private.report_summary_unchecked(target_org, days_back);
end;
$$;

create function public.report_team_workload(target_org uuid)
returns table (member_id uuid, full_name text, open_tasks bigint, blocked_tasks bigint, overdue_tasks bigint)
language plpgsql stable security definer set search_path = '' as $$
begin
  if auth.uid() is null or not public.has_org_permission(target_org, 'workspace.write') then
    raise exception 'Workspace reporting permission required' using errcode = '42501';
  end if;
  return query select * from app_private.report_team_workload_unchecked(target_org);
end;
$$;

revoke all on function public.report_summary(uuid, integer) from public, anon;
revoke all on function public.report_team_workload(uuid) from public, anon;
grant execute on function public.report_summary(uuid, integer) to authenticated;
grant execute on function public.report_team_workload(uuid) to authenticated;
