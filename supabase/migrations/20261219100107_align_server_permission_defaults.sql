-- Keep server-side permission evaluation consistent with the caller-bound helper.
create or replace function public.has_org_permission_for_user(target_org uuid, target_user uuid, permission_key text)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.org_members m
    where m.organization_id = target_org and m.user_id = target_user and m.status = 'active'
      and m.role <> 'client'
      and (
        m.role in ('owner', 'admin')
        or (m.role = 'manager' and permission_key not in (
          'organization.manage', 'finance.manage', 'members.manage',
          'hr.leave.manage', 'hr.attendance.manage', 'hr.payroll.manage',
          'hr.documents.manage'
        ))
        or exists (
          select 1 from public.role_assignments ra join public.roles r on r.id = ra.role_id
          where ra.organization_id = m.organization_id and ra.user_id = m.user_id
            and coalesce((r.permissions ->> permission_key)::boolean, false)
        )
      )
  );
$$;
revoke all on function public.has_org_permission_for_user(uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.has_org_permission_for_user(uuid, uuid, text) to service_role;
