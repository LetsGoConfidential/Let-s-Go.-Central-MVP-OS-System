-- Organization-level leave accrual policies with an idempotent, service-role worker.
alter table public.leave_balances
  add column accrued_days numeric(8,4) not null default 0
    check (accrued_days between 0 and 366);

-- accrued_days is constrained nonnegative, so the existing entitlement plus
-- adjustment check continues to guarantee that the combined allocation is valid.

create table public.leave_accrual_policies (
  organization_id uuid not null references public.organizations(id) on delete cascade,
  leave_year integer not null check (leave_year between 2000 and 2200),
  leave_type text not null check (leave_type in ('Annual', 'Sick', 'Personal')),
  annual_entitlement numeric(5,2) not null check (annual_entitlement between 0 and 366),
  frequency text not null check (frequency in ('monthly', 'annual')),
  effective_from date not null,
  is_active boolean not null default true,
  created_by uuid not null references auth.users(id),
  updated_by uuid not null references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (organization_id, leave_year, leave_type),
  check (extract(year from effective_from)::integer = leave_year)
);
create index leave_accrual_policies_active_idx
  on public.leave_accrual_policies (leave_year, effective_from)
  where is_active;
revoke all on public.leave_accrual_policies from anon, authenticated;
grant select on public.leave_accrual_policies to authenticated;
alter table public.leave_accrual_policies enable row level security;
create policy leave_accrual_policies_hr_read on public.leave_accrual_policies
  for select to authenticated
  using (public.has_org_permission(organization_id, 'hr.leave.manage'));
create trigger leave_accrual_policies_updated_at before update on public.leave_accrual_policies
  for each row execute function public.set_updated_at();
create trigger audit_leave_accrual_policies after insert or update or delete on public.leave_accrual_policies
  for each row execute function public.write_audit_log();

create table public.leave_accrual_events (
  organization_id uuid not null,
  member_id uuid not null,
  leave_year integer not null,
  leave_type text not null,
  period_start date not null,
  days_added numeric(8,4) not null check (days_added > 0 and days_added <= 366),
  created_at timestamptz not null default now(),
  primary key (organization_id, member_id, leave_year, leave_type, period_start),
  foreign key (organization_id, member_id) references public.org_members(organization_id, user_id) on delete cascade,
  foreign key (organization_id, leave_year, leave_type)
    references public.leave_accrual_policies(organization_id, leave_year, leave_type) on delete cascade
);
create index leave_accrual_events_member_year_idx
  on public.leave_accrual_events (organization_id, member_id, leave_year, leave_type, period_start);
revoke all on public.leave_accrual_events from anon, authenticated;
grant select on public.leave_accrual_events to authenticated;
alter table public.leave_accrual_events enable row level security;
create policy leave_accrual_events_read on public.leave_accrual_events for select to authenticated
  using ((member_id = (select auth.uid()) and public.is_org_member(organization_id))
    or public.has_org_permission(organization_id, 'hr.leave.manage'));

create or replace function public.save_leave_accrual_policy(
  target_org uuid,
  target_year integer,
  target_leave_type text,
  target_annual_entitlement numeric,
  target_frequency text,
  target_effective_from date,
  target_active boolean default true
) returns boolean language plpgsql security definer set search_path = '' as $$
declare actor_id uuid := auth.uid(); existing public.leave_accrual_policies%rowtype;
begin
  if actor_id is null or not public.has_org_permission(target_org, 'hr.leave.manage') then
    raise exception 'Not authorized to manage leave accrual policies' using errcode = '42501';
  end if;
  if target_year is null or target_year not between 2000 and 2200
    or target_leave_type not in ('Annual', 'Sick', 'Personal')
    or target_annual_entitlement is null or target_annual_entitlement < 0 or target_annual_entitlement > 366
    or target_annual_entitlement * 2 <> trunc(target_annual_entitlement * 2)
    or (target_active and target_annual_entitlement = 0)
    or target_frequency not in ('monthly', 'annual')
    or target_effective_from is null or extract(year from target_effective_from)::integer <> target_year
    or target_active is null then
    raise exception 'Invalid leave accrual policy' using errcode = '22023';
  end if;

  select * into existing from public.leave_accrual_policies p
  where p.organization_id = target_org and p.leave_year = target_year and p.leave_type = target_leave_type
  for update;
  if found and exists (
    select 1 from public.leave_accrual_events e
    where e.organization_id = target_org and e.leave_year = target_year and e.leave_type = target_leave_type
  ) and (existing.annual_entitlement <> target_annual_entitlement
    or existing.frequency <> target_frequency or existing.effective_from <> target_effective_from) then
    raise exception 'Accrual policy terms are locked after the first accrual; only pause or resume is allowed' using errcode = '22023';
  end if;

  insert into public.leave_accrual_policies (
    organization_id, leave_year, leave_type, annual_entitlement, frequency,
    effective_from, is_active, created_by, updated_by
  ) values (
    target_org, target_year, target_leave_type, target_annual_entitlement, target_frequency,
    target_effective_from, target_active, actor_id, actor_id
  ) on conflict (organization_id, leave_year, leave_type) do update set
    annual_entitlement = excluded.annual_entitlement,
    frequency = excluded.frequency,
    effective_from = excluded.effective_from,
    is_active = excluded.is_active,
    updated_by = actor_id,
    updated_at = now();
  return true;
end;
$$;
revoke all on function public.save_leave_accrual_policy(uuid, integer, text, numeric, text, date, boolean) from public, anon;
grant execute on function public.save_leave_accrual_policy(uuid, integer, text, numeric, text, date, boolean) to authenticated;

create or replace function public.process_leave_accruals(target_day date default current_date, batch_size integer default 500)
returns integer language plpgsql security definer set search_path = '' as $$
declare
  policy_row public.leave_accrual_policies%rowtype;
  member_row record;
  period_cursor date;
  period_end date;
  first_month date;
  matured_month date;
  days_to_add numeric;
  processed integer := 0;
  inserted integer;
begin
  if auth.role() is distinct from 'service_role' then
    raise exception 'Only the leave accrual worker may process accruals' using errcode = '42501';
  end if;
  if target_day is null or target_day > current_date or batch_size is null or batch_size not between 1 and 5000 then
    raise exception 'Invalid leave accrual worker arguments' using errcode = '22023';
  end if;

  for policy_row in
    select p.* from public.leave_accrual_policies p
    where p.is_active and p.leave_year = extract(year from target_day)::integer
    order by p.organization_id, p.leave_type
    for update skip locked
  loop
    for member_row in
      select m.user_id from public.org_members m
      where m.organization_id = policy_row.organization_id and m.status = 'active' and m.role <> 'client'
      order by m.user_id
    loop
      if policy_row.frequency = 'annual' then
        if policy_row.effective_from <= target_day and policy_row.annual_entitlement > 0 then
          period_cursor := policy_row.effective_from;
          days_to_add := policy_row.annual_entitlement;
          insert into public.leave_accrual_events (
            organization_id, member_id, leave_year, leave_type, period_start, days_added
          ) values (
            policy_row.organization_id, member_row.user_id, policy_row.leave_year,
            policy_row.leave_type, period_cursor, days_to_add
          ) on conflict do nothing;
          get diagnostics inserted = row_count;
          if inserted = 1 then
            insert into public.leave_balances (
              organization_id, member_id, leave_year, leave_type, entitled_days,
              accrued_days, adjustment_days, updated_by
            ) values (
              policy_row.organization_id, member_row.user_id, policy_row.leave_year,
              policy_row.leave_type, 0, days_to_add, 0, policy_row.updated_by
            ) on conflict (organization_id, member_id, leave_year, leave_type) do update set
              accrued_days = public.leave_balances.accrued_days + excluded.accrued_days,
              updated_by = policy_row.updated_by,
              updated_at = now();
            insert into public.audit_logs (organization_id, actor_id, action, entity_type, entity_id, changes)
            values (policy_row.organization_id, null, 'create', 'leave_accrual_events',
              concat(member_row.user_id, ':', policy_row.leave_year, ':', policy_row.leave_type, ':', period_cursor),
              jsonb_build_object('member_id', member_row.user_id, 'leave_year', policy_row.leave_year,
                'leave_type', policy_row.leave_type, 'period_start', period_cursor, 'days_added', days_to_add,
                'source', 'service_worker'));
            processed := processed + 1;
            if processed >= batch_size then return processed; end if;
          end if;
        end if;
      else
        first_month := date_trunc('month', policy_row.effective_from)::date;
        if extract(day from policy_row.effective_from) > 1 then
          first_month := (first_month + interval '1 month')::date;
        end if;
        matured_month := date_trunc('month', target_day - 1)::date;
        if first_month <= matured_month and policy_row.annual_entitlement > 0 then
          for period_end in
            select generated.month_start::date
            from generate_series(first_month, matured_month, interval '1 month') as generated(month_start)
            order by generated.month_start
          loop
            period_cursor := period_end;
            days_to_add := policy_row.annual_entitlement / 12;
            insert into public.leave_accrual_events (
              organization_id, member_id, leave_year, leave_type, period_start, days_added
            ) values (
              policy_row.organization_id, member_row.user_id, policy_row.leave_year,
              policy_row.leave_type, period_cursor, days_to_add
            ) on conflict do nothing;
            get diagnostics inserted = row_count;
            if inserted = 1 then
              insert into public.leave_balances (
                organization_id, member_id, leave_year, leave_type, entitled_days,
                accrued_days, adjustment_days, updated_by
              ) values (
                policy_row.organization_id, member_row.user_id, policy_row.leave_year,
                policy_row.leave_type, 0, days_to_add, 0, policy_row.updated_by
              ) on conflict (organization_id, member_id, leave_year, leave_type) do update set
                accrued_days = public.leave_balances.accrued_days + excluded.accrued_days,
                updated_by = policy_row.updated_by,
                updated_at = now();
              insert into public.audit_logs (organization_id, actor_id, action, entity_type, entity_id, changes)
              values (policy_row.organization_id, null, 'create', 'leave_accrual_events',
                concat(member_row.user_id, ':', policy_row.leave_year, ':', policy_row.leave_type, ':', period_cursor),
                jsonb_build_object('member_id', member_row.user_id, 'leave_year', policy_row.leave_year,
                  'leave_type', policy_row.leave_type, 'period_start', period_cursor, 'days_added', days_to_add,
                  'source', 'service_worker'));
              processed := processed + 1;
              if processed >= batch_size then return processed; end if;
            end if;
          end loop;
        end if;
      end if;
    end loop;
  end loop;
  return processed;
end;
$$;
revoke all on function public.process_leave_accruals(date, integer) from public, anon, authenticated;
grant execute on function public.process_leave_accruals(date, integer) to service_role;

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

      select b.entitled_days + b.accrued_days + b.adjustment_days into allocation
      from public.leave_balances b
      where b.organization_id = target_org and b.member_id = request_row.member_id
        and b.leave_year = year_cursor and b.leave_type = request_row.leave_type
      for update;
      if not found then
        raise exception 'Leave allocation is required for this leave type and year' using errcode = '22023';
      end if;

      select count(*)::numeric * case when request_row.duration = 'half_day' then 0.5 else 1 end
      into requested_days
      from generate_series(greatest(request_row.start_date, year_start), least(request_row.end_date, year_end), interval '1 day') as days(day_date)
      where extract(isodow from days.day_date) < 6
        and not exists (
          select 1 from public.organization_holidays h
          where h.organization_id = target_org and h.holiday_date = days.day_date::date and h.active
        );

      select coalesce(sum(day_count), 0) into approved_days
      from (
        select (
          select count(*)::numeric * case when r.duration = 'half_day' then 0.5 else 1 end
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
