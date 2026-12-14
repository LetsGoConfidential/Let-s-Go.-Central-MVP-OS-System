-- Organization managers can maintain reusable department KPI definitions.
-- Templates are references only; they never trigger compensation or access changes.
create table public.organization_kpi_templates (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  department text not null check (char_length(trim(department)) between 2 and 80),
  title text not null check (char_length(trim(title)) between 2 and 120),
  definition text not null check (char_length(trim(definition)) between 8 and 1000),
  source text not null check (char_length(trim(source)) between 2 and 200),
  unit text not null check (unit in ('count', 'percent', 'currency')),
  default_target numeric(12,2) not null check (default_target > 0 and default_target <= 1000000000),
  active boolean not null default true,
  created_by uuid not null default auth.uid() references auth.users(id),
  updated_by uuid not null default auth.uid() references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (unit <> 'percent' or default_target <= 100),
  unique (organization_id, id)
);

create unique index organization_kpi_templates_name_idx
  on public.organization_kpi_templates (organization_id, lower(trim(department)), lower(trim(title)));
create index organization_kpi_templates_active_department_idx
  on public.organization_kpi_templates (organization_id, lower(trim(department)), title) where active;

revoke all on public.organization_kpi_templates from anon, authenticated;
grant select on public.organization_kpi_templates to authenticated;
grant insert (id, organization_id, department, title, definition, source, unit, default_target, created_by, updated_by)
  on public.organization_kpi_templates to authenticated;
grant update (department, title, definition, source, unit, default_target, active, updated_by)
  on public.organization_kpi_templates to authenticated;
alter table public.organization_kpi_templates enable row level security;

create policy organization_kpi_templates_member_read on public.organization_kpi_templates
  for select to authenticated using (
    (active and public.is_org_member(organization_id))
    or public.has_org_permission(organization_id, 'team.performance.manage')
  );
create policy organization_kpi_templates_manager_insert on public.organization_kpi_templates
  for insert to authenticated with check (
    public.has_org_permission(organization_id, 'team.performance.manage')
    and created_by = auth.uid() and updated_by = auth.uid()
  );
create policy organization_kpi_templates_manager_update on public.organization_kpi_templates
  for update to authenticated using (
    public.has_org_permission(organization_id, 'team.performance.manage')
  ) with check (
    public.has_org_permission(organization_id, 'team.performance.manage')
    and updated_by = auth.uid()
  );

create trigger organization_kpi_templates_updated_at
  before update on public.organization_kpi_templates
  for each row execute function public.set_updated_at();
create trigger audit_organization_kpi_templates
  after insert or update on public.organization_kpi_templates
  for each row execute function public.write_audit_log();

alter table public.employee_kpi_goals
  add column definition_snapshot text not null default '',
  add column source_snapshot text not null default '',
  add constraint employee_kpi_goals_definition_snapshot_check
    check (char_length(definition_snapshot) <= 1000),
  add constraint employee_kpi_goals_source_snapshot_check
    check (char_length(source_snapshot) <= 200);
grant insert (definition_snapshot, source_snapshot) on public.employee_kpi_goals to authenticated;
grant update (definition_snapshot, source_snapshot) on public.employee_kpi_goals to authenticated;
