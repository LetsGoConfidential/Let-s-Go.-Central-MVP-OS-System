create or replace function public.update_quotation_draft(
  target_org uuid,
  target_quotation uuid,
  target_client uuid,
  new_quotation_number text,
  quote_currency char(3),
  quote_tax numeric,
  quote_issue_date date,
  quote_valid_until date,
  target_items jsonb,
  document_purchase_order text,
  document_custom_fields jsonb,
  notes_input text,
  terms_input text,
  signature_label_input text
)
returns boolean language plpgsql security definer set search_path = '' as $$
declare quotation_row public.quotations%rowtype;
begin
  if auth.uid() is null or not public.has_org_permission(target_org, 'finance.manage') then
    raise exception 'Finance permission required' using errcode = '42501';
  end if;
  if target_quotation is null or target_client is null
    or new_quotation_number is null or char_length(btrim(new_quotation_number)) not between 2 and 40
    or quote_currency is null or quote_currency !~ '^[A-Z]{3}$'
    or quote_tax is null or quote_tax < 0 or quote_tax > 999999999999.99
    or quote_issue_date is null or quote_valid_until is null or quote_valid_until < quote_issue_date
    or document_purchase_order is null or char_length(btrim(document_purchase_order)) > 60
    or not public.finance_custom_fields_valid(document_custom_fields)
    or notes_input is null or char_length(notes_input) > 2000
    or terms_input is null or char_length(terms_input) > 5000
    or signature_label_input is null or char_length(signature_label_input) > 80 then
    raise exception 'Invalid quotation draft details' using errcode = '22023';
  end if;

  select q.* into quotation_row from public.quotations q
  where q.organization_id = target_org and q.id = target_quotation
  for update;
  if not found or quotation_row.status <> 'draft' then
    raise exception 'Draft quotation not found' using errcode = '22023';
  end if;
  if not exists (
    select 1 from public.clients c
    where c.organization_id = target_org and c.id = target_client and c.status = 'active'
  ) then
    raise exception 'Active client not found in this organization' using errcode = '22023';
  end if;

  update public.quotations set client_id = target_client, quotation_number = btrim(new_quotation_number),
    currency = quote_currency, tax = quote_tax, issue_date = quote_issue_date, valid_until = quote_valid_until,
    purchase_order_number = btrim(document_purchase_order), custom_fields = document_custom_fields,
    document_notes = btrim(notes_input), document_terms = btrim(terms_input),
    signature_label = btrim(signature_label_input)
  where organization_id = target_org and id = target_quotation;

  delete from public.quotation_items item
  where item.organization_id = target_org and item.quotation_id = target_quotation
    and item.id <> (
      select first_item.id from public.quotation_items first_item
      where first_item.organization_id = target_org and first_item.quotation_id = target_quotation
      order by first_item.created_at, first_item.id limit 1
    );
  perform public.apply_document_line_items(target_org, target_quotation, 'quotation', target_items);
  return true;
end;
$$;

revoke all on function public.update_quotation_draft(uuid, uuid, uuid, text, char, numeric, date, date, jsonb, text, jsonb, text, text, text) from public, anon;
grant execute on function public.update_quotation_draft(uuid, uuid, uuid, text, char, numeric, date, date, jsonb, text, jsonb, text, text, text) to authenticated;
