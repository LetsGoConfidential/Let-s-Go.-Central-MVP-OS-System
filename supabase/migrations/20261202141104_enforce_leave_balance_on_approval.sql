-- Serialize approvals by employee/year/type so concurrently approved requests
-- cannot consume more allocated leave than the organization assigned.
create or replace function public.review_leave_request(target_org uuid, request_id uuid, decision text)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  actor_id uuid := auth.uid();
  request_row public.leave_requests%rowtype;
  year_cursor integer;
  year_start date;
  year_end date;
  allocation numeric;
  requested_days integer;
  approved_days integer;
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

      select b.entitled_days + b.adjustment_days into allocation
      from public.leave_balances b
      where b.organization_id = target_org and b.member_id = request_row.member_id
        and b.leave_year = year_cursor and b.leave_type = request_row.leave_type
      for update;
      if not found then
        raise exception 'Leave allocation is required for this leave type and year' using errcode = '22023';
      end if;

      select count(*)::integer into requested_days
      from generate_series(greatest(request_row.start_date, year_start), least(request_row.end_date, year_end), interval '1 day') as days(day_date)
      where extract(isodow from days.day_date) < 6
        and not exists (
          select 1 from public.organization_holidays h
          where h.organization_id = target_org and h.holiday_date = days.day_date::date and h.active
        );

      select coalesce(sum(day_count), 0)::integer into approved_days
      from (
        select (
          select count(*)::integer
          from generate_series(greatest(r.start_date, year_start), least(r.end_date, year_end), interval '1 day') as days(day_date)
          where extract(isodow from days.day_date) < 6
            and not exists (
              select 1 from public.organization_holidays h
              where h.organization_id = target_org and h.holiday_date = days.day_date::date and h.active
            )
        ) as day_count
        from public.leave_requests r
        where r.organization_id = target_org and r.member_id = request_row.member_id
          and r.leave_type = request_row.leave_type and r.status = 'approved' and r.id <> request_row.id
          and r.start_date <= year_end and r.end_date >= year_start
      ) prior_approved;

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
