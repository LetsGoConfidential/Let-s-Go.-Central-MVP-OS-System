-- Keep payroll-facing arrival status consistent when HR approves a corrected check-in.
-- Use the grace snapshot from the original check-in, not today's organization policy.
create or replace function public.review_attendance_correction(target_org uuid, correction_id uuid, decision text)
returns boolean language plpgsql security definer set search_path = '' as $$
declare actor_id uuid := auth.uid(); correction_row public.attendance_corrections%rowtype; org_timezone text;
begin
  if actor_id is null or not public.has_org_permission(target_org, 'hr.attendance.manage') then
    raise exception 'Not authorized to review attendance corrections' using errcode = '42501';
  end if;
  if decision is null or decision not in ('approved', 'rejected') then
    raise exception 'Invalid attendance correction decision' using errcode = '22023';
  end if;
  select c.* into correction_row from public.attendance_corrections c
  where c.organization_id = target_org and c.id = correction_id and c.status = 'pending'
  for update;
  if not found then return false; end if;
  select o.timezone into org_timezone from public.organizations o where o.id = target_org;
  if decision = 'approved' then
    update public.attendance_days set
      checked_in_at = correction_row.proposed_check_in,
      checked_out_at = correction_row.proposed_check_out,
      late_minutes = case
        when scheduled_start_at is not null and late_grace_minutes_at_checkin is not null then
          greatest(0, floor(extract(epoch from (
            (correction_row.proposed_check_in at time zone org_timezone)::time - scheduled_start_at
          )) / 60)::integer - late_grace_minutes_at_checkin::integer)
        else null
      end
    where organization_id = target_org and id = correction_row.attendance_id and member_id = correction_row.member_id;
  end if;
  update public.attendance_corrections set status = decision, decided_by = actor_id, decided_at = now()
  where id = correction_row.id and organization_id = target_org;
  return true;
end;
$$;
revoke all on function public.review_attendance_correction(uuid, uuid, text) from public, anon;
grant execute on function public.review_attendance_correction(uuid, uuid, text) to authenticated;
