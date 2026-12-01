-- Let a specifically assigned Sales role maintain its own lead records while
-- keeping organization-wide pipeline access and conversion manager-controlled.
create or replace function public.save_custom_role(target_org uuid, role_name text, permission_doc jsonb)
returns uuid language plpgsql security definer set search_path = '' as $$
declare role_id uuid; actor_id uuid := auth.uid();
begin
  if actor_id is null or not public.has_org_permission(target_org, 'organization.manage') then
    raise exception 'Not authorized to manage organization roles' using errcode = '42501';
  end if;
  if role_name is null or length(trim(role_name)) < 2 or length(trim(role_name)) > 80
    or permission_doc is null or jsonb_typeof(permission_doc) <> 'object'
    or (permission_doc - array['workspace.write', 'finance.manage', 'team.performance.manage', 'hr.leave.manage', 'hr.attendance.manage', 'hr.people.invite', 'tasks.self.update', 'hr.payroll.manage', 'hr.documents.manage', 'sales.manage_own']) <> '{}'::jsonb
    or exists (select 1 from jsonb_each(permission_doc) p where jsonb_typeof(p.value) <> 'boolean') then
    raise exception 'Invalid custom role definition' using errcode = '22023';
  end if;
  select r.id into role_id from public.roles r where r.organization_id = target_org and lower(r.name) = lower(trim(role_name)) and not r.is_system;
  if role_id is null then
    insert into public.roles (organization_id, name, is_system, permissions)
      values (target_org, trim(role_name), false, permission_doc) returning id into role_id;
    insert into public.audit_logs (organization_id, actor_id, action, entity_type, entity_id, changes)
      values (target_org, actor_id, 'create', 'roles', role_id::text, jsonb_build_object('name', trim(role_name), 'permissions', permission_doc));
  else
    update public.roles set permissions = permission_doc where id = role_id and organization_id = target_org;
    insert into public.audit_logs (organization_id, actor_id, action, entity_type, entity_id, changes)
      values (target_org, actor_id, 'update', 'roles', role_id::text, jsonb_build_object('name', trim(role_name), 'permissions', permission_doc));
  end if;
  return role_id;
end;
$$;

-- Users can update only business-managed lead fields. Ownership, tenant,
-- conversion links, IDs, and timestamps remain outside direct table writes.
revoke update on public.leads from authenticated;
grant update (company_name, contact_name, email, phone, source, stage, estimated_value, probability, next_action, next_action_at)
  on public.leads to authenticated;

create policy sales_owner_insert on public.leads for insert to authenticated with check (
  public.has_org_permission(organization_id, 'workspace.write')
  or (public.has_org_permission(organization_id, 'sales.manage_own') and owner_id = (select auth.uid()))
);

create policy sales_owner_update on public.leads for update to authenticated using (
  public.has_org_permission(organization_id, 'workspace.write')
  or (public.has_org_permission(organization_id, 'sales.manage_own')
      and owner_id = (select auth.uid()) and converted_client_id is null)
) with check (
  public.has_org_permission(organization_id, 'workspace.write')
  or (public.has_org_permission(organization_id, 'sales.manage_own')
      and owner_id = (select auth.uid()) and converted_client_id is null)
);
