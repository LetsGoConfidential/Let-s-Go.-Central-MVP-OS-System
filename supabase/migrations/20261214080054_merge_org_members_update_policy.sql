drop policy org_members_update_own_task_email_preference on public.org_members;

alter policy org_members_write_update on public.org_members
using (
  public.has_org_permission(organization_id, 'organization.manage')
  or ((select auth.uid()) = user_id and status = 'active')
)
with check (
  public.has_org_permission(organization_id, 'organization.manage')
  or ((select auth.uid()) = user_id and status = 'active')
);
