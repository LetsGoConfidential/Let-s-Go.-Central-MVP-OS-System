-- Sales summaries bypass table RLS, so require the same broad workspace
-- permission as organization-wide sales views. Sellers get a separate summary
-- that can aggregate only their own leads.
create schema if not exists app_private;
revoke all on schema app_private from public, anon, authenticated;

alter function public.sales_summary(uuid) set schema app_private;
alter function app_private.sales_summary(uuid) rename to sales_summary_unchecked;
revoke all on function app_private.sales_summary_unchecked(uuid) from public, anon, authenticated;

create function public.sales_summary(target_org uuid)
returns table (open_lead_count bigint, pipeline_value numeric, proposal_count bigint)
language plpgsql stable security definer set search_path = '' as $$
begin
  if auth.uid() is null or not public.has_org_permission(target_org, 'workspace.write') then
    raise exception 'Workspace permission required' using errcode = '42501';
  end if;
  return query select * from app_private.sales_summary_unchecked(target_org);
end;
$$;

create function public.sales_my_summary(target_org uuid)
returns table (open_lead_count bigint, pipeline_value numeric, proposal_count bigint)
language plpgsql stable security definer set search_path = '' as $$
begin
  if auth.uid() is null or not public.is_org_member(target_org) then
    raise exception 'Organization membership required' using errcode = '42501';
  end if;
  return query
  select count(*) filter (where l.stage not in ('won', 'lost')),
         coalesce(sum(l.estimated_value) filter (where l.stage not in ('won', 'lost')), 0),
         count(*) filter (where l.stage = 'proposal')
  from public.leads l
  where l.organization_id = target_org and l.owner_id = auth.uid();
end;
$$;

revoke all on function public.sales_summary(uuid) from public, anon;
revoke all on function public.sales_my_summary(uuid) from public, anon;
grant execute on function public.sales_summary(uuid) to authenticated;
grant execute on function public.sales_my_summary(uuid) to authenticated;

-- Keep the direct PostgREST path consistent with the UI and summary functions.
drop policy tenant_read on public.leads;
create policy tenant_read on public.leads for select to authenticated using (
  public.has_org_permission(organization_id, 'workspace.write') or owner_id = (select auth.uid())
);

drop policy tenant_read on public.deals;
create policy tenant_read on public.deals for select to authenticated using (
  public.has_org_permission(organization_id, 'workspace.write') or owner_id = (select auth.uid())
);

