-- Trigger entry points are only meant to run from their owning triggers.
-- The automation worker is called server-side with the Supabase service role.
revoke all on function public.handle_new_auth_user() from public, anon, authenticated;
revoke all on function public.validate_content_owner_membership() from public, anon, authenticated;
revoke all on function public.write_audit_log() from public, anon, authenticated;

revoke all on function public.process_automation_jobs(integer) from public, anon, authenticated;
grant execute on function public.process_automation_jobs(integer) to service_role;
