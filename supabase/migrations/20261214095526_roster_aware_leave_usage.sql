-- Keep leave deductions and approvals aligned with each employee's effective roster.
create or replace function app_private.count_leave_workdays(
  target_org uuid, target_member uuid, range_start date, range_end date
)
returns numeric
language sql stable security invoker
set search_path = ''
as $$
  select count(*)::numeric
  from generate_series(range_start, range_end, interval '1 day') as day_row(day_date)
  where coalesce(
      (
        select s.is_working_day
        from public.employee_shift_schedules s
        where s.organization_id = target_org
          and s.member_id = target_member
          and s.weekday = extract(dow from day_row.day_date)::smallint
          and s.effective_from <= day_row.day_date::date
        order by s.effective_from desc
        limit 1
      ),
      extract(isodow from day_row.day_date) < 6
    )
    and not exists (
      select 1 from public.organization_holidays h
      where h.organization_id = target_org
        and h.holiday_date = day_row.day_date::date
        and h.active
    );
$$;
revoke all on function app_private.count_leave_workdays(uuid, uuid, date, date) from public, anon, authenticated;

create or replace function public.review_leave_request(target_org uuid, request_id uuid, decision text)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  actor_id uuid := auth.uid();
  request_row public.leave_requests%rowtype;
  year_cursor integer;
  year_start date;
  year_end date;
  allocation numeric;
  requested_days numeric;
  approved_days numeric;
  changed integer;
begin
  if actor_id is null or not public.has_org_permission(target_org, 'hr.leave.manage') then
    raise exception 'Not authorized to review leave requests' using errcode = '42501';
  end if;
  if decision not in ('approved', 'rejected') then
    raise exception 'Invalid leave decision' using errcode = '22023';
  end if;

  select * into request_row from public.leave_requests
  where id = request_id and organization_id = target_org and status = 'pending'
  for update;
  if not found then return false; end if;

  if decision = 'approved' and request_row.leave_type <> 'Unpaid' then
    for year_cursor in extract(year from request_row.start_date)::integer .. extract(year from request_row.end_date)::integer loop
      year_start := make_date(year_cursor, 1, 1);
      year_end := make_date(year_cursor, 12, 31);

      requested_days := app_private.count_leave_workdays(
        target_org, request_row.member_id,
        greatest(request_row.start_date, year_start), least(request_row.end_date, year_end)
      ) * case when request_row.duration = 'half_day' then 0.5 else 1 end;

      select coalesce(sum(
        app_private.count_leave_workdays(
          target_org, r.member_id, greatest(r.start_date, year_start), least(r.end_date, year_end)
        ) * case when r.duration = 'half_day' then 0.5 else 1 end
      ), 0) into approved_days
      from public.leave_requests r
      where r.organization_id = target_org and r.member_id = request_row.member_id
        and r.leave_type = request_row.leave_type and r.status = 'approved' and r.id <> request_row.id
        and r.start_date <= year_end and r.end_date >= year_start;

      select b.entitled_days + b.accrued_days + b.adjustment_days into allocation
      from public.leave_balances b
      where b.organization_id = target_org and b.member_id = request_row.member_id
        and b.leave_year = year_cursor and b.leave_type = request_row.leave_type
      for update;
      if not found then
        raise exception 'Leave allocation is required for this leave type and year' using errcode = '22023';
      end if;

      if requested_days <= 0 then
        raise exception 'The selected dates are not working days on this employee roster' using errcode = '22023';
      end if;
      if allocation - approved_days < requested_days then
        raise exception 'Insufficient leave balance for the requested dates' using errcode = '22023';
      end if;
    end loop;
  end if;

  update public.leave_requests set status = decision, decided_by = actor_id, decided_at = now()
  where id = request_row.id and organization_id = target_org and status = 'pending';
  get diagnostics changed = row_count;
  return changed = 1;
end;
$$;
revoke all on function public.review_leave_request(uuid, uuid, text) from public, anon;
grant execute on function public.review_leave_request(uuid, uuid, text) to authenticated;

create or replace function public.get_leave_usage(target_org uuid, target_year integer)
returns table(member_id uuid, leave_type text, used_days numeric)
language plpgsql stable security definer set search_path = '' as $$
declare
  actor_id uuid := auth.uid();
  first_day date;
  last_day date;
  can_review boolean;
begin
  if actor_id is null or not public.is_org_member(target_org) then
    raise exception 'Not authorized to view leave usage' using errcode = '42501';
  end if;
  can_review := public.has_org_permission(target_org, 'hr.leave.manage');
  first_day := make_date(target_year, 1, 1);
  last_day := make_date(target_year, 12, 31);

  return query
  select r.member_id, r.leave_type,
    sum(app_private.count_leave_workdays(
      target_org, r.member_id, greatest(r.start_date, first_day), least(r.end_date, last_day)
    ) * case when r.duration = 'half_day' then 0.5 else 1 end)::numeric as used_days
  from public.leave_requests r
  where r.organization_id = target_org and r.status = 'approved'
    and r.start_date <= last_day and r.end_date >= first_day
    and (can_review or r.member_id = actor_id)
  group by r.member_id, r.leave_type;
end;
$$;
revoke all on function public.get_leave_usage(uuid, integer) from public, anon;
grant execute on function public.get_leave_usage(uuid, integer) to authenticated;
