drop function public.set_task_assignment_email_preference(uuid, boolean);

revoke update on public.org_members from authenticated;
grant update (email_task_assignment_notifications) on public.org_members to authenticated;

create policy org_members_update_own_task_email_preference
on public.org_members
for update
to authenticated
using ((select auth.uid()) = user_id and status = 'active')
with check ((select auth.uid()) = user_id and status = 'active');
