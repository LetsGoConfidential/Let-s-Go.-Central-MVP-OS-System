alter table public.employee_kpi_goals
  add column department_snapshot text not null default '',
  add column actual_value numeric(12,2) not null default 0;

update public.employee_kpi_goals goals
set department_snapshot = coalesce(m.department, '')
from public.org_members m
where m.organization_id = goals.organization_id and m.user_id = goals.member_id;

alter table public.employee_kpi_goals
  drop constraint if exists employee_kpi_goals_metric_key_check,
  drop constraint if exists employee_kpi_goals_unit_check,
  drop constraint if exists employee_kpi_goals_check,
  add constraint employee_kpi_goals_metric_key_check
    check (metric_key in ('tasks_completed', 'tasks_on_time', 'leads_won', 'custom')),
  add constraint employee_kpi_goals_unit_check
    check (unit in ('count', 'percent', 'currency')),
  add constraint employee_kpi_goals_department_snapshot_check
    check (char_length(department_snapshot) <= 80),
  add constraint employee_kpi_goals_actual_value_check
    check (actual_value >= 0 and (unit <> 'percent' or actual_value <= 100)),
  add constraint employee_kpi_goals_measurement_check
    check (
      (metric_key = 'tasks_on_time' and unit = 'percent' and target <= 100)
      or (metric_key in ('tasks_completed', 'leads_won') and unit = 'count')
      or (metric_key = 'custom' and target > 0)
    );

alter table public.employee_kpi_goals
  add constraint employee_kpi_goals_custom_title_period_key
    unique (organization_id, member_id, metric_key, title, period_start);

create index employee_kpi_goals_department_period_idx
  on public.employee_kpi_goals (organization_id, department_snapshot, period_start desc);
