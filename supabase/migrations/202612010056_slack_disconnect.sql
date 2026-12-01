-- Disconnecting Slack revokes the tenant's stored provider credentials.
-- The integration row remains for an auditable connection history and can be
-- reconnected through the existing OAuth flow.
create or replace function public.disconnect_slack_integration(target_org uuid, target_integration uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  integration_row public.integrations%rowtype;
begin
  if auth.uid() is null or not public.has_org_permission(target_org, 'workspace.write') then
    raise exception 'Workspace permission required' using errcode = '42501';
  end if;

  select * into integration_row
  from public.integrations
  where organization_id = target_org and id = target_integration and provider = 'slack'
  for update;

  if not found or integration_row.status not in ('connected', 'reauthorization_required', 'error') then
    return false;
  end if;

  delete from public.integration_secrets
  where organization_id = target_org and integration_id = target_integration;

  update public.integrations
  set status = 'disconnected',
      external_account_id = null,
      secret_reference = null,
      scopes = '{}',
      last_synced_at = null,
      updated_at = now()
  where organization_id = target_org and id = target_integration;

  return true;
end;
$$;

revoke all on function public.disconnect_slack_integration(uuid, uuid) from public, anon;
grant execute on function public.disconnect_slack_integration(uuid, uuid) to authenticated;
