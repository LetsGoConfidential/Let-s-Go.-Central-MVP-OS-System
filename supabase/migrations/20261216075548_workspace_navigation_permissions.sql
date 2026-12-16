-- Resolve the navigation permissions for the current caller in one request.
create or replace function public.my_workspace_navigation_permissions(target_org uuid)
returns jsonb
language sql stable security invoker set search_path = '' as $$
  select pg_catalog.jsonb_object_agg(permission_key, public.has_org_permission(target_org, permission_key))
  from pg_catalog.unnest(array[
    'workspace.write', 'sales.manage_own', 'tasks.self.update', 'team.performance.manage',
    'finance.manage', 'organization.manage', 'hr.attendance.manage', 'hr.leave.manage', 'hr.payroll.manage'
  ]::text[]) as permissions(permission_key);
$$;

revoke all on function public.my_workspace_navigation_permissions(uuid) from public, anon;
grant execute on function public.my_workspace_navigation_permissions(uuid) to authenticated;
