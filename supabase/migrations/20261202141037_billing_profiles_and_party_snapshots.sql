-- Billing identities are private finance data and are copied onto each draft.
create table public.organization_billing_profiles (
  organization_id uuid primary key references public.organizations(id) on delete cascade,
  legal_name text not null check (char_length(btrim(legal_name)) between 2 and 160),
  address text not null default '' check (char_length(address) <= 1000),
  gstin text not null default '' check (char_length(gstin) <= 20),
  pan text not null default '' check (char_length(pan) <= 20),
  email text not null default '' check (char_length(email) <= 254),
  phone text not null default '' check (char_length(phone) <= 40),
  bank_name text not null default '' check (char_length(bank_name) <= 120),
  account_holder text not null default '' check (char_length(account_holder) <= 160),
  account_number text not null default '' check (char_length(account_number) <= 40),
  ifsc text not null default '' check (char_length(ifsc) <= 20),
  upi_id text not null default '' check (char_length(upi_id) <= 100),
  payment_instructions text not null default '' check (char_length(payment_instructions) <= 1000),
  signature_label text not null default 'Authorised signatory' check (char_length(signature_label) <= 80),
  updated_at timestamptz not null default now()
);

create table public.client_billing_profiles (
  organization_id uuid not null references public.organizations(id) on delete cascade,
  client_id uuid not null,
  billing_name text not null check (char_length(btrim(billing_name)) between 2 and 160),
  address text not null default '' check (char_length(address) <= 1000),
  gstin text not null default '' check (char_length(gstin) <= 20),
  pan text not null default '' check (char_length(pan) <= 20),
  email text not null default '' check (char_length(email) <= 254),
  phone text not null default '' check (char_length(phone) <= 40),
  updated_at timestamptz not null default now(),
  primary key (organization_id, client_id),
  foreign key (organization_id, client_id) references public.clients(organization_id, id) on delete cascade
);

alter table public.organization_billing_profiles enable row level security;
alter table public.client_billing_profiles enable row level security;
revoke all on public.organization_billing_profiles, public.client_billing_profiles from anon;
grant select, insert, update on public.organization_billing_profiles, public.client_billing_profiles to authenticated;
create policy organization_billing_profiles_finance on public.organization_billing_profiles for all to authenticated
  using (public.has_org_permission(organization_id, 'finance.manage'))
  with check (public.has_org_permission(organization_id, 'finance.manage'));
create policy client_billing_profiles_finance on public.client_billing_profiles for all to authenticated
  using (public.has_org_permission(organization_id, 'finance.manage'))
  with check (public.has_org_permission(organization_id, 'finance.manage'));

drop policy tenant_read on public.invoices;
create policy invoice_finance_read on public.invoices for select to authenticated
  using (public.has_org_permission(organization_id, 'finance.manage'));
drop policy invoice_items_read on public.invoice_items;
create policy invoice_items_read on public.invoice_items for select to authenticated
  using (public.has_org_permission(organization_id, 'finance.manage'));
drop policy tenant_read on public.invoice_payments;
create policy invoice_payments_finance_read on public.invoice_payments for select to authenticated
  using (public.has_org_permission(organization_id, 'finance.manage'));
drop policy invoice_credits_read on public.invoice_credits;
create policy invoice_credits_read on public.invoice_credits for select to authenticated
  using (public.has_org_permission(organization_id, 'finance.manage'));
drop policy invoice_refunds_read on public.invoice_refunds;
create policy invoice_refunds_read on public.invoice_refunds for select to authenticated
  using (public.has_org_permission(organization_id, 'finance.manage'));
drop policy tenant_read on public.expenses;
create policy expenses_finance_read on public.expenses for select to authenticated
  using (public.has_org_permission(organization_id, 'finance.manage'));
drop policy quotations_read on public.quotations;
create policy quotations_read on public.quotations for select to authenticated
  using (public.has_org_permission(organization_id, 'finance.manage'));
drop policy quotation_items_read on public.quotation_items;
create policy quotation_items_read on public.quotation_items for select to authenticated
  using (public.has_org_permission(organization_id, 'finance.manage'));

create trigger organization_billing_profiles_updated_at before update on public.organization_billing_profiles
  for each row execute function public.set_updated_at();
create trigger client_billing_profiles_updated_at before update on public.client_billing_profiles
  for each row execute function public.set_updated_at();

create or replace function public.audit_billing_profile_change()
returns trigger language plpgsql security definer set search_path = '' as $$
declare before_data jsonb; after_data jsonb; record_data jsonb; org_id uuid; record_id text; changed_fields jsonb;
begin
  if tg_op <> 'INSERT' then before_data := to_jsonb(old) - 'updated_at'; end if;
  if tg_op <> 'DELETE' then after_data := to_jsonb(new) - 'updated_at'; end if;
  record_data := coalesce(after_data, before_data);
  org_id := (record_data ->> 'organization_id')::uuid;
  record_id := coalesce(record_data ->> 'client_id', record_data ->> 'organization_id');
  select coalesce(jsonb_agg(key order by key), '[]'::jsonb) into changed_fields
  from jsonb_each(coalesce(after_data, '{}'::jsonb)) as fields(key, value)
  where key not in ('organization_id', 'client_id')
    and (before_data is null or before_data -> key is distinct from after_data -> key);
  insert into public.audit_logs (organization_id, actor_id, action, entity_type, entity_id, changes)
  values (org_id, auth.uid(), lower(tg_op), tg_table_name, record_id, jsonb_build_object('changed_fields', changed_fields));
  if tg_op = 'DELETE' then return old; end if;
  return new;
end;
$$;
revoke all on function public.audit_billing_profile_change() from public, anon, authenticated;
create trigger organization_billing_profiles_audit after insert or update on public.organization_billing_profiles
  for each row execute function public.audit_billing_profile_change();
create trigger client_billing_profiles_audit after insert or update on public.client_billing_profiles
  for each row execute function public.audit_billing_profile_change();

insert into public.organization_billing_profiles (organization_id, legal_name)
select o.id, coalesce(nullif(btrim(o.legal_name), ''), o.name) from public.organizations o
on conflict (organization_id) do nothing;

create or replace function public.seed_organization_billing_profile()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.organization_billing_profiles (organization_id, legal_name)
  values (new.id, coalesce(nullif(btrim(new.legal_name), ''), new.name))
  on conflict (organization_id) do nothing;
  return new;
end;
$$;
revoke all on function public.seed_organization_billing_profile() from public, anon, authenticated;
create trigger organizations_seed_billing_profile after insert on public.organizations
  for each row execute function public.seed_organization_billing_profile();

alter table public.invoices
  add column seller_details_snapshot jsonb not null default '{}'::jsonb check (jsonb_typeof(seller_details_snapshot) = 'object'),
  add column buyer_details_snapshot jsonb not null default '{}'::jsonb check (jsonb_typeof(buyer_details_snapshot) = 'object');
alter table public.quotations
  add column seller_details_snapshot jsonb not null default '{}'::jsonb check (jsonb_typeof(seller_details_snapshot) = 'object'),
  add column buyer_details_snapshot jsonb not null default '{}'::jsonb check (jsonb_typeof(buyer_details_snapshot) = 'object');

create or replace function public.snapshot_billing_parties()
returns trigger language plpgsql security definer set search_path = '' as $$
declare seller jsonb; buyer jsonb; org_name text; client_name text;
begin
  if tg_op = 'UPDATE' and (old.status::text <> 'draft' or new.status::text <> 'draft') and (
    new.seller_details_snapshot is distinct from old.seller_details_snapshot
    or new.buyer_details_snapshot is distinct from old.buyer_details_snapshot
  ) then
    raise exception 'Issued document billing details cannot be changed' using errcode = '22023';
  end if;
  if new.status::text <> 'draft' then return new; end if;

  if tg_table_name = 'invoices' and (to_jsonb(new) ->> 'source_quotation_id') is not null then
    return new;
  end if;

  select jsonb_build_object(
    'legal_name', p.legal_name, 'address', p.address, 'gstin', p.gstin, 'pan', p.pan,
    'email', p.email, 'phone', p.phone, 'bank_name', p.bank_name, 'account_holder', p.account_holder,
    'account_number', p.account_number, 'ifsc', p.ifsc, 'upi_id', p.upi_id,
    'payment_instructions', p.payment_instructions, 'signature_label', p.signature_label
  ) into seller from public.organization_billing_profiles p where p.organization_id = new.organization_id;
  if seller is null then
    select coalesce(nullif(o.legal_name, ''), o.name) into org_name from public.organizations o where o.id = new.organization_id;
    seller := jsonb_build_object('legal_name', coalesce(org_name, ''));
  end if;
  select c.name into client_name from public.clients c where c.organization_id = new.organization_id and c.id = new.client_id;
  select jsonb_build_object(
    'billing_name', coalesce(p.billing_name, client_name, 'Client'), 'address', coalesce(p.address, ''),
    'gstin', coalesce(p.gstin, ''), 'pan', coalesce(p.pan, ''), 'email', coalesce(p.email, ''), 'phone', coalesce(p.phone, '')
  ) into buyer from public.client_billing_profiles p where p.organization_id = new.organization_id and p.client_id = new.client_id;
  if buyer is null then buyer := jsonb_build_object('billing_name', coalesce(client_name, 'Client')); end if;
  new.seller_details_snapshot := seller;
  new.buyer_details_snapshot := buyer;
  if coalesce(btrim(new.signature_label), '') = '' then
    new.signature_label := coalesce(seller ->> 'signature_label', '');
  end if;
  return new;
end;
$$;
revoke all on function public.snapshot_billing_parties() from public, anon, authenticated;
create trigger invoices_snapshot_billing_parties before insert or update on public.invoices
  for each row execute function public.snapshot_billing_parties();
create trigger quotations_snapshot_billing_parties before insert or update on public.quotations
  for each row execute function public.snapshot_billing_parties();

-- Invoice and quotation changes are still audited, but private party snapshots
-- (including bank details) are excluded from the generic audit JSON payload.
create or replace function public.write_audit_log()
returns trigger language plpgsql security definer set search_path = '' as $$
declare before_data jsonb; after_data jsonb; row_data jsonb; org_id uuid; record_id text; action_name text;
begin
  if tg_op <> 'INSERT' then before_data := to_jsonb(old); end if;
  if tg_op <> 'DELETE' then after_data := to_jsonb(new); end if;
  if tg_table_name in ('invoices', 'quotations') then
    if before_data is not null then before_data := before_data - 'seller_details_snapshot' - 'buyer_details_snapshot'; end if;
    if after_data is not null then after_data := after_data - 'seller_details_snapshot' - 'buyer_details_snapshot'; end if;
  end if;
  row_data := coalesce(after_data, before_data);
  org_id := (row_data ->> 'organization_id')::uuid;
  record_id := row_data ->> 'id';
  action_name := lower(tg_op);
  insert into public.audit_logs (organization_id, actor_id, action, entity_type, entity_id, changes)
  values (org_id, auth.uid(), action_name, tg_table_name, record_id,
    case when tg_op = 'UPDATE' then jsonb_build_object('before', before_data, 'after', after_data)
         when tg_op = 'DELETE' then jsonb_build_object('before', before_data)
         else jsonb_build_object('after', after_data) end);
  if tg_op = 'DELETE' then return old; end if;
  return new;
end;
$$;

-- Convert an accepted quote using its original party data, even if either profile changed later.
create or replace function public.copy_quotation_template_to_invoice()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.source_quotation_id is not null then
    select q.document_template_id, q.document_template_version, q.document_template_snapshot,
      q.purchase_order_number, q.custom_fields, q.document_notes, q.document_terms, q.signature_label,
      q.seller_details_snapshot, q.buyer_details_snapshot
      into new.document_template_id, new.document_template_version, new.document_template_snapshot,
        new.purchase_order_number, new.custom_fields, new.document_notes, new.document_terms, new.signature_label,
        new.seller_details_snapshot, new.buyer_details_snapshot
    from public.quotations q where q.organization_id = new.organization_id and q.id = new.source_quotation_id;
    if not found then raise exception 'Source quotation not found'; end if;
  end if;
  return new;
end;
$$;

-- Only newly created or edited drafts are populated. Existing issued documents
-- remain unchanged and must not be retroactively rewritten from mutable profiles.
