-- Production staff can see content assigned to them; workspace managers keep
-- the full tenant view. Review notes follow the same parent-record boundary.
drop policy tenant_read on public.content_items;
create policy tenant_read on public.content_items for select to authenticated
  using (
    public.is_org_member(organization_id)
    and (owner_id = (select auth.uid()) or public.has_org_permission(organization_id, 'workspace.write'))
  );

drop policy content_reviews_read on public.content_reviews;
create policy content_reviews_read on public.content_reviews for select to authenticated
  using (
    public.is_org_member(organization_id)
    and exists (
      select 1
      from public.content_items item
      where item.organization_id = content_reviews.organization_id
        and item.id = content_reviews.content_item_id
        and (item.owner_id = (select auth.uid()) or public.has_org_permission(item.organization_id, 'workspace.write'))
    )
  );

create or replace function public.validate_content_owner_membership()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.owner_id is not null and not exists (
    select 1 from public.org_members m
    where m.organization_id = new.organization_id
      and m.user_id = new.owner_id
      and m.status = 'active'
  ) then
    raise exception 'Content owner must be an active member of the same organization' using errcode = '23514';
  end if;
  return new;
end;
$$;

create trigger validate_content_owner_membership
  before insert or update of owner_id, organization_id on public.content_items
  for each row execute function public.validate_content_owner_membership();
