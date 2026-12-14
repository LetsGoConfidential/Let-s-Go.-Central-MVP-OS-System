create or replace function public.update_invoice_draft(
  target_org uuid,
  target_invoice uuid,
  target_client uuid,
  new_invoice_number text,
  invoice_currency char(3),
  invoice_tax numeric,
  new_issue_date date,
  new_due_date date,
  target_items jsonb,
  document_purchase_order text,
  document_custom_fields jsonb,
  notes_input text,
  terms_input text,
  signature_label_input text
)
returns boolean language plpgsql security definer set search_path = '' as $$
declare invoice_row public.invoices%rowtype;
begin
  if auth.uid() is null or not public.has_org_permission(target_org, 'finance.manage') then
    raise exception 'Finance permission required' using errcode = '42501';
  end if;
  if target_invoice is null or target_client is null
    or new_invoice_number is null or char_length(btrim(new_invoice_number)) not between 2 and 40
    or invoice_currency is null or invoice_currency !~ '^[A-Z]{3}$'
    or invoice_tax is null or invoice_tax < 0 or invoice_tax > 999999999999.99
    or new_issue_date is null or new_due_date is null or new_due_date < new_issue_date
    or document_purchase_order is null or char_length(btrim(document_purchase_order)) > 60
    or not public.finance_custom_fields_valid(document_custom_fields)
    or notes_input is null or char_length(notes_input) > 2000
    or terms_input is null or char_length(terms_input) > 5000
    or signature_label_input is null or char_length(signature_label_input) > 80 then
    raise exception 'Invalid invoice draft details' using errcode = '22023';
  end if;

  select i.* into invoice_row from public.invoices i
  where i.organization_id = target_org and i.id = target_invoice
  for update;
  if not found or invoice_row.status <> 'draft' then
    raise exception 'Draft invoice not found' using errcode = '22023';
  end if;
  if not exists (
    select 1 from public.clients c
    where c.organization_id = target_org and c.id = target_client and c.status = 'active'
  ) then
    raise exception 'Active client not found in this organization' using errcode = '22023';
  end if;

  update public.invoices set client_id = target_client, invoice_number = btrim(new_invoice_number),
    currency = invoice_currency, tax = invoice_tax, issue_date = new_issue_date, due_date = new_due_date,
    purchase_order_number = btrim(document_purchase_order), custom_fields = document_custom_fields,
    document_notes = btrim(notes_input), document_terms = btrim(terms_input),
    signature_label = btrim(signature_label_input)
  where organization_id = target_org and id = target_invoice;

  -- Preserve the first row so apply_document_line_items can update it, while
  -- removing stale trailing rows before it inserts the submitted line set.
  delete from public.invoice_items item
  where item.organization_id = target_org and item.invoice_id = target_invoice
    and item.id <> (
      select first_item.id from public.invoice_items first_item
      where first_item.organization_id = target_org and first_item.invoice_id = target_invoice
      order by first_item.created_at, first_item.id limit 1
    );
  perform public.apply_document_line_items(target_org, target_invoice, 'invoice', target_items);
  return true;
end;
$$;

revoke all on function public.update_invoice_draft(uuid, uuid, uuid, text, char, numeric, date, date, jsonb, text, jsonb, text, text, text) from public, anon;
grant execute on function public.update_invoice_draft(uuid, uuid, uuid, text, char, numeric, date, date, jsonb, text, jsonb, text, text, text) to authenticated;
