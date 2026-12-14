-- Employee payment instructions are stored as authenticated application-layer
-- ciphertext. This table intentionally has no generic row-audit trigger: audit
-- events must never copy the encrypted payload or private bank identifiers.
create table public.employee_bank_details (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  member_id uuid not null,
  encrypted_payload text not null check (char_length(encrypted_payload) between 60 and 4096),
  encryption_version text not null check (encryption_version = 'v1'),
  account_last_four text not null check (account_last_four ~ '^[A-Z0-9]{4}$'),
  updated_by uuid not null references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (organization_id, member_id)
    references public.org_members(organization_id, user_id) on delete cascade,
  unique (organization_id, member_id)
);

create index employee_bank_details_updated_by_idx
  on public.employee_bank_details (updated_by);

alter table public.employee_bank_details enable row level security;
revoke all on public.employee_bank_details from anon, authenticated;
grant select on public.employee_bank_details to authenticated;
create policy employee_bank_details_read on public.employee_bank_details
  for select to authenticated
  using (
    public.is_org_member(organization_id) and
    (member_id = (select auth.uid()) or public.has_org_permission(organization_id, 'hr.payroll.manage'))
  );

create or replace function public.save_employee_bank_details(
  target_org uuid,
  target_member uuid,
  target_encrypted_payload text,
  target_encryption_version text,
  target_account_last_four text
) returns uuid language plpgsql security definer set search_path = '' as $$
declare actor_id uuid := auth.uid(); bank_record_id uuid;
begin
  if actor_id is null or not public.has_org_permission(target_org, 'hr.payroll.manage') then
    raise exception 'Payroll permission required to manage employee bank details' using errcode = '42501';
  end if;
  if target_encrypted_payload is null or char_length(target_encrypted_payload) < 60
    or char_length(target_encrypted_payload) > 4096
    or target_encryption_version is distinct from 'v1'
    or target_account_last_four is null or target_account_last_four !~ '^[A-Z0-9]{4}$' then
    raise exception 'Invalid encrypted bank details' using errcode = '22023';
  end if;
  if not exists (
    select 1 from public.org_members m
    where m.organization_id = target_org and m.user_id = target_member
      and m.status = 'active' and m.role <> 'client'
  ) then
    raise exception 'Active employee not found in this organization' using errcode = '22023';
  end if;

  insert into public.employee_bank_details (
    organization_id, member_id, encrypted_payload, encryption_version,
    account_last_four, updated_by, updated_at
  ) values (
    target_org, target_member, target_encrypted_payload, target_encryption_version,
    target_account_last_four, actor_id, now()
  ) on conflict (organization_id, member_id) do update set
    encrypted_payload = excluded.encrypted_payload,
    encryption_version = excluded.encryption_version,
    account_last_four = excluded.account_last_four,
    updated_by = excluded.updated_by,
    updated_at = now()
  returning id into bank_record_id;

  insert into public.audit_logs (organization_id, actor_id, action, entity_type, entity_id, changes)
  values (target_org, actor_id, 'update', 'employee_bank_details', bank_record_id::text,
    jsonb_build_object('member_id', target_member, 'account_last_four', target_account_last_four));
  return bank_record_id;
end;
$$;

revoke all on function public.save_employee_bank_details(uuid, uuid, text, text, text) from public, anon;
grant execute on function public.save_employee_bank_details(uuid, uuid, text, text, text) to authenticated;

drop policy if exists audit_scoped_read on public.audit_logs;
create policy audit_scoped_read on public.audit_logs
  for select to authenticated
  using (
    public.has_org_permission(organization_id, 'organization.manage')
    or (
      entity_type in ('leave_requests', 'leave_balances', 'leave_accrual_policies',
        'leave_accrual_events', 'organization_holidays')
      and public.has_org_permission(organization_id, 'hr.leave.manage')
    )
    or (
      entity_type in ('attendance_days', 'attendance_corrections',
        'attendance_policies', 'employee_shift_schedules')
      and public.has_org_permission(organization_id, 'hr.attendance.manage')
    )
    or (
      entity_type in ('employee_compensation', 'compensation_proposals', 'payroll_runs', 'employee_bank_details')
      and public.has_org_permission(organization_id, 'hr.payroll.manage')
    )
  );
