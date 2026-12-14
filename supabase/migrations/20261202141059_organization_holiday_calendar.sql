-- Organization holiday calendars are shared with employees and managed only
-- by a role that already has permission to administer leave.
create table public.organization_holidays (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  holiday_date date not null,
  title text not null check (char_length(trim(title)) between 2 and 120),
  active boolean not null default true,
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, holiday_date)
);
create index organization_holidays_org_date_idx
  on public.organization_holidays (organization_id, holiday_date) where active;
revoke all on public.organization_holidays from anon, authenticated;
grant select on public.organization_holidays to authenticated;
alter table public.organization_holidays enable row level security;
create policy organization_holidays_member_read on public.organization_holidays for select to authenticated
  using (active and public.is_org_member(organization_id));
create trigger organization_holidays_updated_at before update on public.organization_holidays
  for each row execute function public.set_updated_at();
create trigger audit_organization_holidays after insert or update or delete on public.organization_holidays
  for each row execute function public.write_audit_log();

create or replace function public.save_organization_holiday(
  target_org uuid,
  target_date date,
  target_title text
) returns uuid language plpgsql security definer set search_path = '' as $$
declare actor_id uuid := auth.uid(); holiday_id uuid;
begin
  if actor_id is null or not public.has_org_permission(target_org, 'hr.leave.manage') then
    raise exception 'Not authorized to manage organization holidays' using errcode = '42501';
  end if;
  if target_date is null or target_date < date '2000-01-01' or target_date > date '2200-12-31'
    or target_title is null or char_length(trim(target_title)) < 2 or char_length(trim(target_title)) > 120 then
    raise exception 'Invalid organization holiday' using errcode = '22023';
  end if;
  insert into public.organization_holidays (organization_id, holiday_date, title, active, created_by)
  values (target_org, target_date, trim(target_title), true, actor_id)
  on conflict (organization_id, holiday_date) do update set
    title = excluded.title, active = true, updated_at = now()
  returning id into holiday_id;
  return holiday_id;
end;
$$;
revoke all on function public.save_organization_holiday(uuid, date, text) from public, anon;
grant execute on function public.save_organization_holiday(uuid, date, text) to authenticated;

create or replace function public.deactivate_organization_holiday(target_org uuid, holiday_id uuid)
returns boolean language plpgsql security definer set search_path = '' as $$
declare actor_id uuid := auth.uid(); changed integer;
begin
  if actor_id is null or not public.has_org_permission(target_org, 'hr.leave.manage') then
    raise exception 'Not authorized to manage organization holidays' using errcode = '42501';
  end if;
  update public.organization_holidays set active = false, updated_at = now()
  where organization_id = target_org and id = holiday_id and active;
  get diagnostics changed = row_count;
  return changed = 1;
end;
$$;
revoke all on function public.deactivate_organization_holiday(uuid, uuid) from public, anon;
grant execute on function public.deactivate_organization_holiday(uuid, uuid) to authenticated;
