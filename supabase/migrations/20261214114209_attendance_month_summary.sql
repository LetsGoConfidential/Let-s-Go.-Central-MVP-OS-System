-- Monthly attendance metrics follow the caller's RLS visibility. Employees see
-- only themselves; HR-authorized members can aggregate the whole organization.
create or replace function public.attendance_month_summary(
  target_org uuid,
  target_month date
)
returns table (
  member_id uuid,
  days_present bigint,
  completed_days bigint,
  elapsed_seconds bigint,
  late_days bigint
)
language sql
stable
security invoker
set search_path = ''
as $$
  select
    attendance.member_id,
    count(*) filter (where attendance.checked_in_at is not null),
    count(*) filter (where attendance.checked_in_at is not null and attendance.checked_out_at is not null),
    coalesce(
      sum(greatest(0, floor(extract(epoch from (coalesce(attendance.checked_out_at, now()) - attendance.checked_in_at)))::bigint))
        filter (where attendance.checked_in_at is not null),
      0
    )::bigint,
    count(*) filter (where coalesce(attendance.late_minutes, 0) > 0)
  from public.attendance_days as attendance
  where attendance.organization_id = target_org
    and attendance.work_date >= date_trunc('month', target_month)::date
    and attendance.work_date < (date_trunc('month', target_month) + interval '1 month')::date
  group by attendance.member_id;
$$;

revoke all on function public.attendance_month_summary(uuid, date) from public, anon;
grant execute on function public.attendance_month_summary(uuid, date) to authenticated;
