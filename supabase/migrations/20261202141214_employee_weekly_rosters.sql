-- Make the employee schedule editor a complete, auditable seven-day roster.
alter table public.employee_shift_schedules
  add column is_working_day boolean not null default true;

alter table public.employee_shift_schedules
  alter column starts_at drop not null,
  alter column ends_at drop not null;

alter table public.employee_shift_schedules
  drop constraint if exists employee_shift_schedules_check,
  drop constraint if exists employee_shift_schedules_check1;

alter table public.employee_shift_schedules
  add constraint employee_shift_schedules_day_shape check (
    (is_working_day and starts_at is not null and ends_at is not null
      and ends_at > starts_at
      and break_minutes < extract(epoch from (ends_at - starts_at)) / 60)
    or (not is_working_day and starts_at is null and ends_at is null and break_minutes = 0)
  );

-- Keep the legacy single-day action safe when turning a previous off day back on.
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
    organization_id, member_id, weekday, starts_at, ends_at, break_minutes,
    effective_from, created_by, is_working_day
  ) values (target_org, target_member, target_weekday, target_start, target_end,
    target_break_minutes, target_effective_from, actor_id, true)
  on conflict (organization_id, member_id, weekday, effective_from) do update
    set starts_at = excluded.starts_at, ends_at = excluded.ends_at,
      break_minutes = excluded.break_minutes, is_working_day = true
  returning id into schedule_id;
  return schedule_id;
end;
$$;
revoke all on function public.save_employee_shift_schedule(uuid, uuid, integer, time, time, integer, date) from public, anon;
grant execute on function public.save_employee_shift_schedule(uuid, uuid, integer, time, time, integer, date) to authenticated;

create or replace function public.save_employee_weekly_shift_schedule(
  target_org uuid, target_member uuid, target_effective_from date, target_schedule jsonb
)
returns integer language plpgsql security definer set search_path = '' as $$
declare
  actor_id uuid := auth.uid(); entry jsonb; day_index integer; start_time time; end_time time;
  day_break integer; working boolean; seen_days integer[] := '{}'; saved_count integer := 0;
begin
  if actor_id is null or not public.has_org_permission(target_org, 'hr.attendance.manage') then
    raise exception 'Not authorized to manage employee shifts' using errcode = '42501';
  end if;
  if target_effective_from is null then
    raise exception 'A complete seven-day shift roster is required' using errcode = '22023';
  end if;
  if jsonb_typeof(target_schedule) is distinct from 'array' then
    raise exception 'A complete seven-day shift roster is required' using errcode = '22023';
  end if;
  if jsonb_array_length(target_schedule) <> 7 then
    raise exception 'A complete seven-day shift roster is required' using errcode = '22023';
  end if;
  if not exists (select 1 from public.org_members m where m.organization_id = target_org
      and m.user_id = target_member and m.status = 'active' and m.role <> 'client') then
    raise exception 'Employee is not active in this organization' using errcode = '22023';
  end if;

  for entry in select value from jsonb_array_elements(target_schedule) loop
    if jsonb_typeof(entry) is distinct from 'object'
      or coalesce(entry->>'weekday', '') !~ '^[0-6]$'
      or jsonb_typeof(entry->'working_day') is distinct from 'boolean' then
      raise exception 'Invalid shift schedule' using errcode = '22023';
    end if;
    day_index := (entry->>'weekday')::integer;
    if day_index = any(seen_days) then
      raise exception 'Weekday must appear exactly once' using errcode = '22023';
    end if;
    seen_days := array_append(seen_days, day_index);
    working := (entry->>'working_day')::boolean;
    if working then
      if coalesce(entry->>'starts_at', '') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
        or coalesce(entry->>'ends_at', '') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
        or coalesce(entry->>'break_minutes', '') !~ '^[0-9]{1,3}$' then
        raise exception 'Invalid shift schedule' using errcode = '22023';
      end if;
      start_time := (entry->>'starts_at')::time;
      end_time := (entry->>'ends_at')::time;
      day_break := (entry->>'break_minutes')::integer;
      if end_time <= start_time or day_break < 0 or day_break > 720
        or day_break >= extract(epoch from (end_time - start_time)) / 60 then
        raise exception 'Invalid shift schedule' using errcode = '22023';
      end if;
    else
      start_time := null;
      end_time := null;
      day_break := 0;
    end if;
    insert into public.employee_shift_schedules (
      organization_id, member_id, weekday, starts_at, ends_at, break_minutes,
      effective_from, created_by, is_working_day
    ) values (target_org, target_member, day_index, start_time, end_time, day_break,
      target_effective_from, actor_id, working)
    on conflict (organization_id, member_id, weekday, effective_from) do update
      set starts_at = excluded.starts_at, ends_at = excluded.ends_at,
        break_minutes = excluded.break_minutes, is_working_day = excluded.is_working_day;
    saved_count := saved_count + 1;
  end loop;
  if cardinality(seen_days) <> 7 then
    raise exception 'A complete seven-day shift roster is required' using errcode = '22023';
  end if;
  return saved_count;
end;
$$;
revoke all on function public.save_employee_weekly_shift_schedule(uuid, uuid, date, jsonb) from public, anon;
grant execute on function public.save_employee_weekly_shift_schedule(uuid, uuid, date, jsonb) to authenticated;
