grant update on public.org_members to authenticated;

create or replace function public.guard_task_email_preference_update()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if auth.uid() = old.user_id
    and not public.has_org_permission(old.organization_id, 'organization.manage')
    and (to_jsonb(new) - 'email_task_assignment_notifications')
      is distinct from (to_jsonb(old) - 'email_task_assignment_notifications') then
    raise exception 'Only task notification preference may be updated'
      using errcode = '42501';
  end if;
  return new;
end;
$$;
revoke all on function public.guard_task_email_preference_update() from public, anon, authenticated;

create trigger guard_task_email_preference_update
before update on public.org_members
for each row execute function public.guard_task_email_preference_update();
