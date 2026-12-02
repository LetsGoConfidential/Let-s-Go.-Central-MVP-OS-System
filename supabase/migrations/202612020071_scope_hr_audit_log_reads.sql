-- Keep complete audit history for workspace administrators, while HR roles
-- can review only the operational events their permissions cover.
drop policy if exists audit_admin_read on public.audit_logs;
create policy audit_scoped_read on public.audit_logs
  for select to authenticated
  using (
    public.has_org_permission(organization_id, 'organization.manage')
    or (
      entity_type in ('leave_requests', 'leave_balances', 'leave_accrual_policies',
        'leave_accrual_events', 'organization_holidays')
      and public.has_org_permission(organization_id, 'hr.leave.manage')
    )
    or (
      entity_type in ('attendance_days', 'attendance_corrections',
        'attendance_policies', 'employee_shift_schedules')
      and public.has_org_permission(organization_id, 'hr.attendance.manage')
    )
    or (
      entity_type in ('employee_compensation', 'compensation_proposals', 'payroll_runs')
      and public.has_org_permission(organization_id, 'hr.payroll.manage')
    )
  );
