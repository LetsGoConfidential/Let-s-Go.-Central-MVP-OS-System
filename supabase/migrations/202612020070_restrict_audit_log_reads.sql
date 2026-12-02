-- Audit history can include sensitive HR and operational metadata. Keep reads
-- available to organization owners and administrators only; never allow writes
-- directly from authenticated clients.
drop policy if exists tenant_read on public.audit_logs;
create policy audit_admin_read on public.audit_logs
  for select to authenticated
  using (public.has_org_permission(organization_id, 'organization.manage'));
