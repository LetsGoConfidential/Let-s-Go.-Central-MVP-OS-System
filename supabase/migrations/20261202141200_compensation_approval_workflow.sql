-- Sensitive compensation changes are proposed first and applied only after a
-- different payroll-authorized person approves them. Organization owners keep
-- their direct founder override through set_employee_compensation.
create table public.compensation_proposals (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  member_id uuid not null,
  effective_from date not null,
  monthly_base numeric(14, 2) not null check (monthly_base >= 0),
  monthly_allowance numeric(14, 2) not null default 0 check (monthly_allowance >= 0),
  monthly_bonus_target numeric(14, 2) not null default 0 check (monthly_bonus_target >= 0),
  currency text not null check (currency ~ '^[A-Z]{3}$'),
  change_reason text not null check (char_length(trim(change_reason)) between 3 and 500),
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  proposed_by uuid not null references auth.users(id),
  decided_by uuid references auth.users(id),
  decided_at timestamptz,
  created_at timestamptz not null default now(),
  foreign key (organization_id, member_id) references public.org_members(organization_id, user_id) on delete cascade,
  check ((status = 'pending' and decided_by is null and decided_at is null)
    or (status <> 'pending' and decided_by is not null and decided_at is not null))
);

create index compensation_proposals_org_status_idx
  on public.compensation_proposals (organization_id, status, created_at desc);
create unique index compensation_proposals_one_pending_per_member_idx
  on public.compensation_proposals (organization_id, member_id) where status = 'pending';

revoke all on public.compensation_proposals from anon, authenticated;
grant select on public.compensation_proposals to authenticated;
alter table public.compensation_proposals enable row level security;
create policy compensation_proposals_read on public.compensation_proposals for select to authenticated
  using ((member_id = (select auth.uid()) and public.is_org_member(organization_id))
    or public.has_org_permission(organization_id, 'hr.payroll.manage'));

-- Shared private write primitive. Callers provide the verified actor identity;
-- public execute is revoked and only audited security-definer workflows use it.
create or replace function public.apply_employee_compensation(
  target_org uuid, target_member uuid, target_effective_from date,
  target_monthly_base numeric, target_monthly_allowance numeric,
  target_monthly_bonus_target numeric, target_currency text,
  target_reason text, actor_id uuid
) returns uuid language plpgsql security definer set search_path = '' as $$
declare current_row public.employee_compensation%rowtype; compensation_id uuid;
begin
  if actor_id is null or target_effective_from is null or target_monthly_base is null or target_monthly_base < 0
    or target_monthly_allowance is null or target_monthly_allowance < 0
    or target_monthly_bonus_target is null or target_monthly_bonus_target < 0
    or target_currency is null or target_currency !~ '^[A-Z]{3}$'
    or target_reason is null or char_length(trim(target_reason)) < 3 or char_length(target_reason) > 500 then
    raise exception 'Invalid employee compensation details' using errcode = '22023';
  end if;
  if not exists (select 1 from public.org_members m where m.organization_id = target_org
    and m.user_id = target_member and m.status = 'active' and m.role <> 'client') then
    raise exception 'Active employee not found in this organization' using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(target_org::text || ':' || target_member::text, 0));
  select c.* into current_row from public.employee_compensation c
    where c.organization_id = target_org and c.member_id = target_member and c.effective_to is null for update;
  if found then
    if target_effective_from <= current_row.effective_from then
      raise exception 'A compensation change must start after the current effective date' using errcode = '22023';
    end if;
    update public.employee_compensation set effective_to = target_effective_from - 1
      where id = current_row.id and organization_id = target_org;
  end if;
  insert into public.employee_compensation (
    organization_id, member_id, effective_from, monthly_base, monthly_allowance,
    monthly_bonus_target, currency, change_reason, created_by
  ) values (target_org, target_member, target_effective_from, target_monthly_base,
    target_monthly_allowance, target_monthly_bonus_target, target_currency, trim(target_reason), actor_id)
    returning id into compensation_id;
  insert into public.audit_logs (organization_id, actor_id, action, entity_type, entity_id, changes)
    values (target_org, actor_id, case when current_row.id is null then 'create' else 'update' end,
      'employee_compensation', compensation_id::text,
      jsonb_build_object('member_id', target_member, 'effective_from', target_effective_from, 'currency', target_currency));
  return compensation_id;
end;
$$;
revoke all on function public.apply_employee_compensation(uuid, uuid, date, numeric, numeric, numeric, text, text, uuid) from public, anon, authenticated;

-- Replace the old direct HR write with a founder-only override. Payroll staff
-- must use the proposal and second-person approval path below.
create or replace function public.set_employee_compensation(
  target_org uuid, target_member uuid, target_effective_from date,
  target_monthly_base numeric, target_monthly_allowance numeric,
  target_monthly_bonus_target numeric, target_currency text, target_reason text
) returns uuid language plpgsql security definer set search_path = '' as $$
declare actor_id uuid := auth.uid();
begin
  if actor_id is null or not exists (select 1 from public.org_members m where m.organization_id = target_org
      and m.user_id = actor_id and m.status = 'active' and m.role = 'owner') then
    raise exception 'Only the organization owner can directly override compensation' using errcode = '42501';
  end if;
  return public.apply_employee_compensation(target_org, target_member, target_effective_from,
    target_monthly_base, target_monthly_allowance, target_monthly_bonus_target,
    target_currency, target_reason, actor_id);
end;
$$;
revoke all on function public.set_employee_compensation(uuid, uuid, date, numeric, numeric, numeric, text, text) from public, anon;
grant execute on function public.set_employee_compensation(uuid, uuid, date, numeric, numeric, numeric, text, text) to authenticated;

create or replace function public.propose_employee_compensation(
  target_org uuid, target_member uuid, target_effective_from date,
  target_monthly_base numeric, target_monthly_allowance numeric,
  target_monthly_bonus_target numeric, target_currency text, target_reason text
) returns uuid language plpgsql security definer set search_path = '' as $$
declare actor_id uuid := auth.uid(); proposal_id uuid;
begin
  if actor_id is null or not public.has_org_permission(target_org, 'hr.payroll.manage') then
    raise exception 'Payroll permission required to propose compensation' using errcode = '42501';
  end if;
  if target_effective_from is null or target_monthly_base is null or target_monthly_base < 0
    or target_monthly_allowance is null or target_monthly_allowance < 0
    or target_monthly_bonus_target is null or target_monthly_bonus_target < 0
    or target_currency is null or target_currency !~ '^[A-Z]{3}$'
    or target_reason is null or char_length(trim(target_reason)) < 3 or char_length(target_reason) > 500 then
    raise exception 'Invalid employee compensation details' using errcode = '22023';
  end if;
  if not exists (select 1 from public.org_members m where m.organization_id = target_org
    and m.user_id = target_member and m.status = 'active' and m.role <> 'client') then
    raise exception 'Active employee not found in this organization' using errcode = '22023';
  end if;
  insert into public.compensation_proposals (organization_id, member_id, effective_from,
    monthly_base, monthly_allowance, monthly_bonus_target, currency, change_reason, proposed_by)
  values (target_org, target_member, target_effective_from, target_monthly_base,
    target_monthly_allowance, target_monthly_bonus_target, target_currency, trim(target_reason), actor_id)
  returning id into proposal_id;
  insert into public.audit_logs (organization_id, actor_id, action, entity_type, entity_id, changes)
    values (target_org, actor_id, 'propose', 'compensation_proposals', proposal_id::text,
      jsonb_build_object('member_id', target_member, 'effective_from', target_effective_from));
  return proposal_id;
exception when unique_violation then
  raise exception 'An employee already has a pending compensation proposal' using errcode = '23505';
end;
$$;
revoke all on function public.propose_employee_compensation(uuid, uuid, date, numeric, numeric, numeric, text, text) from public, anon;
grant execute on function public.propose_employee_compensation(uuid, uuid, date, numeric, numeric, numeric, text, text) to authenticated;

create or replace function public.decide_compensation_proposal(target_org uuid, target_proposal uuid, decision text)
returns boolean language plpgsql security definer set search_path = '' as $$
declare actor_id uuid := auth.uid(); proposal public.compensation_proposals%rowtype;
begin
  if actor_id is null or not public.has_org_permission(target_org, 'hr.payroll.manage') then
    raise exception 'Payroll permission required to decide compensation proposals' using errcode = '42501';
  end if;
  if decision not in ('approve', 'reject') then raise exception 'Invalid compensation decision' using errcode = '22023'; end if;
  select p.* into proposal from public.compensation_proposals p
    where p.organization_id = target_org and p.id = target_proposal for update;
  if not found or proposal.status <> 'pending' then
    raise exception 'Pending compensation proposal not found' using errcode = '22023';
  end if;
  if proposal.proposed_by = actor_id or proposal.member_id = actor_id then
    raise exception 'A different payroll-authorized reviewer must decide this proposal' using errcode = '42501';
  end if;
  if decision = 'approve' then
    perform public.apply_employee_compensation(target_org, proposal.member_id, proposal.effective_from,
      proposal.monthly_base, proposal.monthly_allowance, proposal.monthly_bonus_target,
      proposal.currency, proposal.change_reason, actor_id);
  end if;
  update public.compensation_proposals set status = case when decision = 'approve' then 'approved' else 'rejected' end,
    decided_by = actor_id, decided_at = now() where id = target_proposal and organization_id = target_org;
  insert into public.audit_logs (organization_id, actor_id, action, entity_type, entity_id, changes)
    values (target_org, actor_id, decision, 'compensation_proposals', target_proposal::text,
      jsonb_build_object('member_id', proposal.member_id, 'effective_from', proposal.effective_from));
  return true;
end;
$$;
revoke all on function public.decide_compensation_proposal(uuid, uuid, text) from public, anon;
grant execute on function public.decide_compensation_proposal(uuid, uuid, text) to authenticated;
