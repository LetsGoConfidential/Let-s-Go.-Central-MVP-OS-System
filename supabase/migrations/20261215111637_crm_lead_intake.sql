-- Receipts are private to the RPC and make retries safe within an actor's tenant.
create table public.crm_lead_import_receipts (
  organization_id uuid not null references public.organizations(id) on delete cascade,
  actor_id uuid not null references auth.users(id) on delete cascade,
  request_key text not null check (request_key ~ '^[A-Za-z0-9._:-]{8,120}$'),
  payload_hash text not null,
  lead_id uuid not null,
  created_at timestamptz not null default now(),
  primary key (organization_id, actor_id, request_key),
  foreign key (organization_id, lead_id) references public.leads(organization_id, id) on delete cascade
);
alter table public.crm_lead_import_receipts enable row level security;
revoke all on public.crm_lead_import_receipts from public, anon, authenticated;
create index crm_lead_import_receipts_lead_idx on public.crm_lead_import_receipts (organization_id, lead_id);
create index crm_lead_import_receipts_actor_idx on public.crm_lead_import_receipts (actor_id);

create function public.import_crm_lead(
  target_org uuid, request_key text, company_name text, contact_name text, contact_email text, contact_phone text, lead_source text
)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  normalized jsonb;
  fingerprint text;
  receipt public.crm_lead_import_receipts%rowtype;
  new_lead uuid;
begin
  if actor is null or not (public.has_org_permission(target_org, 'workspace.write')
      or public.has_org_permission(target_org, 'sales.manage_own')) then
    raise exception 'Sales permission required' using errcode = '42501';
  end if;
  if request_key is null or request_key !~ '^[A-Za-z0-9._:-]{8,120}$'
     or company_name is null or length(btrim(company_name)) not between 2 and 160
     or length(coalesce(contact_name, '')) > 120 or length(coalesce(contact_email, '')) > 254
     or length(coalesce(contact_phone, '')) > 40 or length(coalesce(lead_source, '')) > 80
     or (nullif(btrim(contact_email), '') is not null and btrim(contact_email) !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$') then
    raise exception 'Invalid lead details' using errcode = '22023';
  end if;
  normalized := jsonb_build_object('company', btrim(company_name), 'contact', nullif(btrim(contact_name), ''),
    'email', nullif(lower(btrim(contact_email)), ''), 'phone', nullif(btrim(contact_phone), ''),
    'source', coalesce(nullif(btrim(lead_source), ''), 'CRM API'));
  fingerprint := encode(sha256(convert_to(normalized::text, 'UTF8')), 'hex');
  perform pg_advisory_xact_lock(hashtextextended(target_org::text || ':' || actor::text || ':' || request_key, 0));
  select * into receipt from public.crm_lead_import_receipts r
    where r.organization_id = target_org and r.actor_id = actor and r.request_key = import_crm_lead.request_key;
  if found then
    if receipt.payload_hash <> fingerprint then
      raise exception 'Request key already used with different data' using errcode = '23505';
    end if;
    return receipt.lead_id;
  end if;
  insert into public.leads (organization_id, company_name, contact_name, email, phone, source, owner_id)
    values (target_org, normalized->>'company', normalized->>'contact', normalized->>'email',
      normalized->>'phone', normalized->>'source', actor) returning id into new_lead;
  insert into public.crm_lead_import_receipts (organization_id, actor_id, request_key, payload_hash, lead_id)
    values (target_org, actor, request_key, fingerprint, new_lead);
  return new_lead;
end;
$$;
revoke all on function public.import_crm_lead(uuid,text,text,text,text,text,text) from public, anon;
grant execute on function public.import_crm_lead(uuid,text,text,text,text,text,text) to authenticated;
