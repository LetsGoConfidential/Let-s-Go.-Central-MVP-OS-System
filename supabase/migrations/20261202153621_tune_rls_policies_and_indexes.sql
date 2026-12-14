-- Init-plan friendly auth lookups keep the identity value stable for each query
-- rather than evaluating auth.uid() for every candidate row.
alter policy ai_action_drafts_owner_read on public.ai_action_drafts
  using (public.is_org_member(organization_id) and user_id = (select auth.uid()));
alter policy attendance_days_read on public.attendance_days
  using ((member_id = (select auth.uid()) and public.is_org_member(organization_id))
    or public.has_org_permission(organization_id, 'hr.attendance.manage'));
alter policy employee_kpi_manager_insert on public.employee_kpi_goals
  with check (public.has_org_permission(organization_id, 'team.performance.manage')
    and created_by = (select auth.uid()) and updated_by = (select auth.uid()));
alter policy employee_kpi_manager_update on public.employee_kpi_goals
  using (public.has_org_permission(organization_id, 'team.performance.manage'))
  with check (public.has_org_permission(organization_id, 'team.performance.manage')
    and updated_by = (select auth.uid()));
alter policy employee_kpi_read on public.employee_kpi_goals
  using ((member_id = (select auth.uid()) and public.is_org_member(organization_id))
    or public.has_org_permission(organization_id, 'team.performance.manage'));
alter policy leave_requests_employee_cancel on public.leave_requests
  using (member_id = (select auth.uid()) and status = 'pending' and public.is_org_member(organization_id))
  with check (member_id = (select auth.uid()) and status = 'cancelled'
    and decided_by is null and decided_at is null and public.is_org_member(organization_id));
alter policy leave_requests_employee_create on public.leave_requests
  with check (member_id = (select auth.uid()) and status = 'pending'
    and decided_by is null and decided_at is null and public.is_org_member(organization_id));
alter policy leave_requests_read on public.leave_requests
  using ((member_id = (select auth.uid()) and public.is_org_member(organization_id))
    or public.has_org_permission(organization_id, 'hr.leave.manage'));
alter policy organization_files_write on public.organization_files
  with check (public.has_org_permission(organization_id, 'workspace.write')
    and uploaded_by = (select auth.uid()));
alter policy organization_kpi_templates_manager_insert on public.organization_kpi_templates
  with check (public.has_org_permission(organization_id, 'team.performance.manage')
    and created_by = (select auth.uid()) and updated_by = (select auth.uid()));
alter policy organization_kpi_templates_manager_update on public.organization_kpi_templates
  using (public.has_org_permission(organization_id, 'team.performance.manage'))
  with check (public.has_org_permission(organization_id, 'team.performance.manage')
    and updated_by = (select auth.uid()));
alter policy team_performance_manager_insert on public.team_performance_reviews
  with check (public.has_org_permission(organization_id, 'team.performance.manage')
    and author_id = (select auth.uid()) and updated_by = (select auth.uid()));
alter policy team_performance_manager_update on public.team_performance_reviews
  using (public.has_org_permission(organization_id, 'team.performance.manage'))
  with check (public.has_org_permission(organization_id, 'team.performance.manage')
    and updated_by = (select auth.uid()));

-- These policies are DML authorization. Keeping them off SELECT avoids a
-- second permissive read path; each table's dedicated read policy stays intact.
do $$
declare policy_row record;
begin
  for policy_row in
    select * from (values
      ('clients', 'tenant_write', 'public.has_org_permission(organization_id, ''workspace.write'')'),
      ('contacts', 'tenant_write', 'public.has_org_permission(organization_id, ''workspace.write'')'),
      ('content_items', 'tenant_write', 'public.has_org_permission(organization_id, ''workspace.write'')'),
      ('deals', 'tenant_write', 'public.has_org_permission(organization_id, ''workspace.write'')'),
      ('expenses', 'tenant_write', 'public.has_org_permission(organization_id, ''finance.manage'')'),
      ('finance_document_templates', 'finance_document_templates_write', 'public.has_org_permission(organization_id, ''finance.manage'')'),
      ('invoice_items', 'invoice_items_write', 'public.has_org_permission(organization_id, ''finance.manage'')'),
      ('org_members', 'tenant_write', 'public.has_org_permission(organization_id, ''organization.manage'')'),
      ('organizations', 'tenant_write', 'public.has_org_permission(id, ''organization.manage'')'),
      ('projects', 'tenant_write', 'public.has_org_permission(organization_id, ''workspace.write'')'),
      ('quotation_items', 'quotation_items_write', 'public.has_org_permission(organization_id, ''finance.manage'')'),
      ('quotations', 'quotations_write', 'public.has_org_permission(organization_id, ''finance.manage'')'),
      ('role_assignments', 'tenant_write', 'public.has_org_permission(organization_id, ''organization.manage'')'),
      ('roles', 'tenant_write', 'public.has_org_permission(organization_id, ''organization.manage'')'),
      ('tasks', 'tenant_write', 'public.has_org_permission(organization_id, ''workspace.write'')')
    ) as policies(table_name, policy_to_replace, permission_expression)
  loop
    execute format('drop policy %I on public.%I', policy_row.policy_to_replace, policy_row.table_name);
    execute format('create policy %I on public.%I for insert to authenticated with check (%s)',
      policy_row.table_name || '_write_insert', policy_row.table_name, policy_row.permission_expression);
    execute format('create policy %I on public.%I for update to authenticated using (%s) with check (%s)',
      policy_row.table_name || '_write_update', policy_row.table_name,
      policy_row.permission_expression, policy_row.permission_expression);
    execute format('create policy %I on public.%I for delete to authenticated using (%s)',
      policy_row.table_name || '_write_delete', policy_row.table_name, policy_row.permission_expression);
  end loop;
end $$;

-- Sales owner writes and manager writes are combined without widening either
-- path; the owner path remains limited to their own unconverted leads.
drop policy tenant_write on public.leads;
drop policy sales_owner_insert on public.leads;
drop policy sales_owner_update on public.leads;
create policy leads_write_insert on public.leads for insert to authenticated
  with check (
    public.has_org_permission(organization_id, 'workspace.write')
    or (public.has_org_permission(organization_id, 'sales.manage_own') and owner_id = (select auth.uid()))
  );
create policy leads_write_update on public.leads for update to authenticated
  using (
    public.has_org_permission(organization_id, 'workspace.write')
    or (public.has_org_permission(organization_id, 'sales.manage_own')
      and owner_id = (select auth.uid()) and converted_client_id is null)
  )
  with check (
    public.has_org_permission(organization_id, 'workspace.write')
    or (public.has_org_permission(organization_id, 'sales.manage_own')
      and owner_id = (select auth.uid()) and converted_client_id is null)
  );
create policy leads_write_delete on public.leads for delete to authenticated
  using (public.has_org_permission(organization_id, 'workspace.write'));

-- The later constraints are the composite unique keys referenced by the child
-- foreign keys; these earlier duplicate constraints have no dependents.
alter table public.automation_runs drop constraint automation_runs_org_id_unique;
alter table public.integrations drop constraint integrations_org_id_unique;
