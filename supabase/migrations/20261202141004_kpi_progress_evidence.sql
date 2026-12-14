-- Keep manager-tracked KPI changes attributable and evidence-backed.
-- The composite key makes tenant ownership enforceable on child records even
-- though each goal also has a globally unique id primary key.
alter table public.employee_kpi_goals
  add constraint employee_kpi_goals_organization_id_id_key unique (organization_id, id);

create table public.employee_kpi_updates (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  goal_id uuid not null,
  previous_value numeric(12,2) not null check (previous_value >= 0),
  actual_value numeric(12,2) not null check (actual_value >= 0),
  evidence text not null check (char_length(trim(evidence)) between 8 and 1000),
  actor_id uuid not null references auth.users(id),
  created_at timestamptz not null default now(),
  foreign key (organization_id, goal_id)
    references public.employee_kpi_goals(organization_id, id) on delete cascade
);

create index employee_kpi_updates_goal_created_idx
  on public.employee_kpi_updates (organization_id, goal_id, created_at desc);

revoke all on public.employee_kpi_updates from anon, authenticated;
grant select on public.employee_kpi_updates to authenticated;
alter table public.employee_kpi_updates enable row level security;

create policy employee_kpi_updates_read on public.employee_kpi_updates
  for select to authenticated using (
    public.has_org_permission(organization_id, 'team.performance.manage')
    or exists (
      select 1 from public.employee_kpi_goals goal
      where goal.organization_id = employee_kpi_updates.organization_id
        and goal.id = employee_kpi_updates.goal_id
        and goal.member_id = (select auth.uid())
        and public.is_org_member(employee_kpi_updates.organization_id)
    )
  );

-- Goal definitions can still be inserted/edited by authorized managers, but
-- direct writes cannot set or change the measured result without evidence.
revoke insert, update on public.employee_kpi_goals from authenticated;
grant insert (
  organization_id, member_id, metric_key, title, target, unit,
  department_snapshot, period_start, period_end, updated_by
) on public.employee_kpi_goals to authenticated;
grant update (
  title, target, unit, department_snapshot, period_start, period_end, updated_by
) on public.employee_kpi_goals to authenticated;

create or replace function public.record_employee_kpi_progress(
  target_org uuid,
  target_goal uuid,
  new_value numeric,
  progress_evidence text
)
returns numeric
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor_id uuid := auth.uid();
  goal_row public.employee_kpi_goals%rowtype;
  evidence_text text := trim(coalesce(progress_evidence, ''));
begin
  if actor_id is null or not public.has_org_permission(target_org, 'team.performance.manage') then
    raise exception 'Performance permission required' using errcode = '42501';
  end if;
  if new_value is null or new_value < 0 or new_value > 1000000000
    or char_length(evidence_text) < 8 or char_length(evidence_text) > 1000 then
    raise exception 'Invalid KPI progress update' using errcode = '22023';
  end if;

  select * into goal_row
  from public.employee_kpi_goals
  where organization_id = target_org and id = target_goal and metric_key = 'custom'
  for update;
  if not found then
    raise exception 'Manager-tracked KPI goal not found' using errcode = '22023';
  end if;
  if goal_row.unit = 'percent' and new_value > 100 then
    raise exception 'Percentage KPI cannot exceed 100' using errcode = '22023';
  end if;

  insert into public.employee_kpi_updates (
    organization_id, goal_id, previous_value, actual_value, evidence, actor_id
  ) values (
    target_org, goal_row.id, goal_row.actual_value, new_value, evidence_text, actor_id
  );

  update public.employee_kpi_goals
  set actual_value = new_value, updated_by = actor_id
  where organization_id = target_org and id = target_goal;

  return new_value;
end;
$$;

revoke all on function public.record_employee_kpi_progress(uuid, uuid, numeric, text) from public, anon;
grant execute on function public.record_employee_kpi_progress(uuid, uuid, numeric, text) to authenticated;
