-- Snapshot scheduled arrival and the org's configured grace period at check-in.
create table public.attendance_policies (
  organization_id uuid primary key references public.organizations(id) on delete cascade,
  late_grace_minutes smallint not null default 10 check (late_grace_minutes between 0 and 180),
  created_by uuid,
  updated_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
revoke all on public.attendance_policies from anon, authenticated;
grant select on public.attendance_policies to authenticated;
alter table public.attendance_policies enable row level security;
create policy attendance_policies_read on public.attendance_policies for select to authenticated
  using (public.is_org_member(organization_id));
create trigger attendance_policies_updated_at before update on public.attendance_policies
  for each row execute function public.set_updated_at();
create trigger audit_attendance_policies after insert or update or delete on public.attendance_policies
  for each row execute function public.write_audit_log();

create or replace function public.save_attendance_policy(target_org uuid, target_late_grace_minutes integer)
returns integer language plpgsql security definer set search_path = '' as $$
declare actor_id uuid := auth.uid(); saved_grace integer;
begin
  if actor_id is null or not public.has_org_permission(target_org, 'hr.attendance.manage') then
    raise exception 'Not authorized to manage attendance policy' using errcode = '42501';
  end if;
  if target_late_grace_minutes is null or target_late_grace_minutes < 0 or target_late_grace_minutes > 180 then
    raise exception 'Invalid attendance grace period' using errcode = '22023';
  end if;
  insert into public.attendance_policies (organization_id, late_grace_minutes, created_by, updated_by)
    values (target_org, target_late_grace_minutes, actor_id, actor_id)
  on conflict (organization_id) do update
    set late_grace_minutes = excluded.late_grace_minutes, updated_by = actor_id
  returning late_grace_minutes into saved_grace;
  return saved_grace;
end;
$$;
revoke all on function public.save_attendance_policy(uuid, integer) from public, anon;
grant execute on function public.save_attendance_policy(uuid, integer) to authenticated;

alter table public.attendance_days
  add column scheduled_start_at time,
  add column late_grace_minutes_at_checkin smallint,
  add column late_minutes integer check (late_minutes is null or late_minutes >= 0);

create or replace function public.record_attendance(target_org uuid, action_name text)
returns public.attendance_days language plpgsql security definer set search_path = '' as $$
declare
  actor_id uuid := auth.uid(); day_value date; local_now timestamp; org_timezone text;
  row_value public.attendance_days%rowtype; grace_minutes integer := 10; start_value time; working_value boolean;
  late_value integer;
begin
  if actor_id is null or not exists (
    select 1 from public.org_members m where m.organization_id = target_org
      and m.user_id = actor_id and m.status = 'active' and m.role <> 'client'
  ) then
    raise exception 'Not authorized to record attendance' using errcode = '42501';
  end if;
  if action_name not in ('check_in', 'check_out') then
    raise exception 'Invalid attendance action' using errcode = '22023';
  end if;
  select o.timezone, now() at time zone o.timezone
    into org_timezone, local_now from public.organizations o where o.id = target_org;
  if org_timezone is null then
    raise exception 'Organization was not found' using errcode = '22023';
  end if;
  day_value := local_now::date;
  if action_name = 'check_in' then
    select p.late_grace_minutes into grace_minutes from public.attendance_policies p where p.organization_id = target_org;
    grace_minutes := coalesce(grace_minutes, 10);
    select s.is_working_day, s.starts_at into working_value, start_value
      from public.employee_shift_schedules s
      where s.organization_id = target_org and s.member_id = actor_id
        and s.weekday = extract(dow from day_value)::integer
        and s.effective_from <= day_value
      order by s.effective_from desc limit 1;
    if working_value is true and start_value is not null then
      late_value := greatest(0, floor(extract(epoch from (local_now::time - start_value)) / 60)::integer - grace_minutes);
    else
      start_value := null;
      late_value := null;
    end if;
    insert into public.attendance_days (
      organization_id, member_id, work_date, checked_in_at,
      scheduled_start_at, late_grace_minutes_at_checkin, late_minutes
    ) values (
      target_org, actor_id, day_value, now(),
      start_value, grace_minutes::smallint, late_value
    ) on conflict (organization_id, member_id, work_date) do nothing;
  else
    update public.attendance_days set checked_out_at = now()
      where organization_id = target_org and member_id = actor_id and work_date = day_value and checked_out_at is null;
    if not found then
      raise exception 'No open attendance record for today' using errcode = '22023';
    end if;
  end if;
  select * into row_value from public.attendance_days
    where organization_id = target_org and member_id = actor_id and work_date = day_value;
  return row_value;
end;
$$;
revoke all on function public.record_attendance(uuid, text) from public, anon;
grant execute on function public.record_attendance(uuid, text) to authenticated;
