-- Give the production workflow a private, tenant-scoped media library for each content item.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'content-assets', 'content-assets', false, 52428800,
  array['application/pdf','image/jpeg','image/png','image/webp','image/gif','video/mp4','video/quicktime']
)
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

create table public.content_item_assets (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  content_item_id uuid not null,
  storage_path text not null,
  original_filename text not null check (length(btrim(original_filename)) between 1 and 180),
  mime_type text not null check (mime_type in ('application/pdf','image/jpeg','image/png','image/webp','image/gif','video/mp4','video/quicktime')),
  size_bytes bigint not null check (size_bytes > 0 and size_bytes <= 52428800),
  uploaded_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  unique (organization_id, storage_path),
  unique (organization_id, content_item_id, id),
  foreign key (organization_id, content_item_id)
    references public.content_items(organization_id, id) on delete cascade,
  check (storage_path like organization_id::text || '/' || content_item_id::text || '/%')
);
create index content_item_assets_recent_idx
  on public.content_item_assets (organization_id, content_item_id, created_at desc);
alter table public.content_item_assets enable row level security;
revoke all on public.content_item_assets from anon, authenticated;
grant select, insert, delete on public.content_item_assets to authenticated;

create function public.can_manage_content_assets(target_org uuid, target_item uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.content_items item
    where item.organization_id = target_org and item.id = target_item
      and (
        public.has_org_permission(target_org, 'workspace.write')
        or (
          item.owner_id = (select auth.uid())
          and public.has_org_permission(target_org, 'content.manage_own')
          and (
            item.status = 'draft'
            or (item.status = 'review' and exists (
              select 1 from public.content_reviews review
              where review.organization_id = item.organization_id
                and review.content_item_id = item.id
                and review.id = (
                  select latest.id from public.content_reviews latest
                  where latest.organization_id = item.organization_id and latest.content_item_id = item.id
                  order by latest.created_at desc, latest.id desc limit 1
                )
                and review.decision = 'changes_requested'
            ))
          )
        )
      )
  );
$$;
revoke all on function public.can_manage_content_assets(uuid, uuid) from public, anon;
grant execute on function public.can_manage_content_assets(uuid, uuid) to authenticated;

create policy content_item_assets_read on public.content_item_assets for select to authenticated
  using (
    public.is_org_member(content_item_assets.organization_id)
    and
    exists (
      select 1 from public.content_items item
      where item.organization_id = content_item_assets.organization_id
        and item.id = content_item_assets.content_item_id
    )
  );
create policy content_item_assets_add on public.content_item_assets for insert to authenticated
  with check (
    uploaded_by = (select auth.uid())
    and public.can_manage_content_assets(organization_id, content_item_id)
  );
create policy content_item_assets_remove on public.content_item_assets for delete to authenticated
  using (public.can_manage_content_assets(organization_id, content_item_id));
create trigger audit_change after insert or delete on public.content_item_assets
  for each row execute function public.write_audit_log();

create policy content_assets_read on storage.objects for select to authenticated
  using (
    bucket_id = 'content-assets'
    and exists (
      select 1 from public.content_item_assets asset
      where asset.storage_path = name and asset.organization_id::text = (storage.foldername(name))[1]
        and asset.content_item_id::text = (storage.foldername(name))[2]
        and public.is_org_member(asset.organization_id)
    )
  );
create policy content_assets_insert on storage.objects for insert to authenticated
  with check (
    bucket_id = 'content-assets'
    and exists (
      select 1 from public.content_item_assets asset
      where asset.storage_path = name and asset.uploaded_by = (select auth.uid())
        and public.can_manage_content_assets(asset.organization_id, asset.content_item_id)
    )
  );
create policy content_assets_delete on storage.objects for delete to authenticated
  using (
    bucket_id = 'content-assets'
    and exists (
      select 1 from public.content_item_assets asset
      where asset.storage_path = name
        and public.can_manage_content_assets(asset.organization_id, asset.content_item_id)
    )
  );
