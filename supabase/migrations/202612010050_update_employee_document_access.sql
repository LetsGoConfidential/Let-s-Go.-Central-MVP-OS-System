create function public.update_employee_document_access(
  target_org uuid,
  target_document uuid,
  new_category text,
  new_employee_visible boolean
)
returns boolean language plpgsql security definer set search_path = '' as $$
declare actor_id uuid := auth.uid(); doc public.employee_documents%rowtype;
begin
  if actor_id is null or not public.has_org_permission(target_org, 'hr.documents.manage') then
    raise exception 'HR document permission required' using errcode = '42501';
  end if;
  if new_category is null or new_category not in ('contract','identity','tax','certificate','other') or new_employee_visible is null then
    raise exception 'Invalid employee document details' using errcode = '22023';
  end if;
  select * into doc from public.employee_documents d
  where d.organization_id = target_org and d.id = target_document for update;
  if not found then return false; end if;
  update public.employee_documents set category = new_category, employee_visible = new_employee_visible
  where organization_id = target_org and id = target_document;
  insert into public.audit_logs (organization_id, actor_id, action, entity_type, entity_id, changes)
  values (target_org, actor_id, 'update', 'employee_documents', target_document::text,
    jsonb_build_object('member_id', doc.member_id,
      'before', jsonb_build_object('category', doc.category, 'employee_visible', doc.employee_visible),
      'after', jsonb_build_object('category', new_category, 'employee_visible', new_employee_visible)));
  return true;
end;
$$;
revoke all on function public.update_employee_document_access(uuid, uuid, text, boolean) from public, anon;
grant execute on function public.update_employee_document_access(uuid, uuid, text, boolean) to authenticated;
