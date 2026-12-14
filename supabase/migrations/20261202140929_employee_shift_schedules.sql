-- Organization-scoped weekly shift templates for attendance planning.
create table public.employee_shift_schedules (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  member_id uuid not null,
  weekday smallint not null check (weekday between 0 and 6),
  starts_at time not null,
  ends_at time not null,
  break_minutes integer not null default 0 check (break_minutes between 0 and 720),
  effective_from date not null default current_date,
  created_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (organization_id, member_id) references public.org_members(organization_id, user_id) on delete cascade,
  check (ends_at > starts_at),
  check (break_minutes < extract(epoch from (ends_at - starts_at)) / 60),
  unique (organization_id, member_id, weekday, effective_from)
);
create index employee_shift_schedules_member_idx
  on public.employee_shift_schedules (organization_id, member_id, effective_from desc, weekday);
revoke all on public.employee_shift_schedules from anon, authenticated;
grant select on public.employee_shift_schedules to authenticated;
alter table public.employee_shift_schedules enable row level security;
create policy employee_shift_schedules_read on public.employee_shift_schedules for select to authenticated
  using ((member_id = (select auth.uid()) and public.is_org_member(organization_id))
    or public.has_org_permission(organization_id, 'hr.attendance.manage'));
create trigger employee_shift_schedules_updated_at before update on public.employee_shift_schedules
  for each row execute function public.set_updated_at();
create trigger audit_employee_shift_schedules after insert or update or delete on public.employee_shift_schedules
  for each row execute function public.write_audit_log();

create or replace function public.save_employee_shift_schedule(
  target_org uuid, target_member uuid, target_weekday integer,
  target_start time, target_end time, target_break_minutes integer, target_effective_from date
)
returns uuid language plpgsql security definer set search_path = '' as $$
declare actor_id uuid := auth.uid(); schedule_id uuid;
begin
  if actor_id is null or not public.has_org_permission(target_org, 'hr.attendance.manage') then
    raise exception 'Not authorized to manage employee shifts' using errcode = '42501';
  end if;
  if target_weekday not between 0 and 6 or target_start is null or target_end is null
    or target_end <= target_start or target_break_minutes is null or target_break_minutes < 0
    or target_break_minutes >= extract(epoch from (target_end - target_start)) / 60
    or target_effective_from is null then
    raise exception 'Invalid shift schedule' using errcode = '22023';
  end if;
  if not exists (select 1 from public.org_members m where m.organization_id = target_org
      and m.user_id = target_member and m.status = 'active' and m.role <> 'client') then
    raise exception 'Employee is not active in this organization' using errcode = '22023';
  end if;
  insert into public.employee_shift_schedules (
    organization_id, member_id, weekday, starts_at, ends_at, break_minutes, effective_from, created_by
  ) values (target_org, target_member, target_weekday, target_start, target_end,
    target_break_minutes, target_effective_from, actor_id)
  on conflict (organization_id, member_id, weekday, effective_from) do update
    set starts_at = excluded.starts_at, ends_at = excluded.ends_at,
      break_minutes = excluded.break_minutes
  returning id into schedule_id;
  return schedule_id;
end;
$$;
revoke all on function public.save_employee_shift_schedule(uuid, uuid, integer, time, time, integer, date) from public, anon;
grant execute on function public.save_employee_shift_schedule(uuid, uuid, integer, time, time, integer, date) to authenticated;
