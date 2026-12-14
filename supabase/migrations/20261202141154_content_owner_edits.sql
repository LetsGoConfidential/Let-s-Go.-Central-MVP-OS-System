-- Let assigned production staff update their own content copy without broad
-- workspace write access. Assignment, scheduling, and review decisions remain
-- restricted to workspace writers.
create or replace function public.save_custom_role(target_org uuid, role_name text, permission_doc jsonb)
returns uuid language plpgsql security definer set search_path = '' as $$
declare role_id uuid; actor_id uuid := auth.uid();
begin
  if actor_id is null or not public.has_org_permission(target_org, 'organization.manage') then
    raise exception 'Not authorized to manage organization roles' using errcode = '42501';
  end if;
  if role_name is null or length(trim(role_name)) < 2 or length(trim(role_name)) > 80
    or permission_doc is null or jsonb_typeof(permission_doc) <> 'object'
    or (permission_doc - array['workspace.write', 'finance.manage', 'team.performance.manage', 'hr.leave.manage', 'hr.attendance.manage', 'hr.people.invite', 'tasks.self.update', 'hr.payroll.manage', 'hr.documents.manage', 'sales.manage_own', 'content.manage_own']) <> '{}'::jsonb
    or exists (select 1 from jsonb_each(permission_doc) p where jsonb_typeof(p.value) <> 'boolean') then
    raise exception 'Invalid custom role definition' using errcode = '22023';
  end if;
  select r.id into role_id from public.roles r where r.organization_id = target_org and lower(r.name) = lower(trim(role_name)) and not r.is_system;
  if role_id is null then
    insert into public.roles (organization_id, name, is_system, permissions)
      values (target_org, trim(role_name), false, permission_doc) returning id into role_id;
    insert into public.audit_logs (organization_id, actor_id, action, entity_type, entity_id, changes)
      values (target_org, actor_id, 'create', 'roles', role_id::text, jsonb_build_object('name', trim(role_name), 'permissions', permission_doc));
  else
    update public.roles set permissions = permission_doc where id = role_id and organization_id = target_org;
    insert into public.audit_logs (organization_id, actor_id, action, entity_type, entity_id, changes)
      values (target_org, actor_id, 'update', 'roles', role_id::text, jsonb_build_object('name', trim(role_name), 'permissions', permission_doc));
  end if;
  return role_id;
end;
$$;

create or replace function public.update_assigned_content(
  target_org uuid,
  target_item uuid,
  new_title text,
  new_format text,
  new_channel text,
  new_caption text,
  submit_for_review boolean default false
)
returns void language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  current_item public.content_items%rowtype;
  latest_decision text;
  title_text text := btrim(coalesce(new_title, ''));
  channel_text text := nullif(btrim(coalesce(new_channel, '')), '');
  caption_text text := nullif(btrim(coalesce(new_caption, '')), '');
begin
  if actor is null or not public.has_org_permission(target_org, 'content.manage_own') then
    raise exception 'Assigned content permission required' using errcode = '42501';
  end if;
  if char_length(title_text) < 2 or char_length(title_text) > 200
    or new_format is null
    or new_format not in ('post', 'story', 'video', 'email', 'article', 'other')
    or char_length(coalesce(channel_text, '')) > 80
    or char_length(coalesce(caption_text, '')) > 5000 then
    raise exception 'Invalid content fields' using errcode = '22023';
  end if;

  select * into current_item from public.content_items item
  where item.organization_id = target_org and item.id = target_item and item.owner_id = actor
  for update;
  if not found then raise exception 'Assigned content item not found' using errcode = '42501'; end if;
  if current_item.status not in ('draft', 'review') then
    raise exception 'Only draft content or requested revisions can be edited' using errcode = '22023';
  end if;
  if current_item.status = 'review' then
    select review.decision into latest_decision from public.content_reviews review
    where review.organization_id = target_org and review.content_item_id = target_item
    order by review.created_at desc, review.id desc limit 1;
    if latest_decision is distinct from 'changes_requested' then
      raise exception 'A reviewer must request changes before this content can be edited' using errcode = '22023';
    end if;
  end if;

  update public.content_items set
    title = title_text,
    format = new_format,
    channel = channel_text,
    caption = caption_text,
    status = case when submit_for_review then 'review'::public.content_status else current_item.status end
  where organization_id = target_org and id = target_item;

  if submit_for_review then
    insert into public.content_reviews (organization_id, content_item_id, reviewer_id, decision, feedback)
      values (target_org, target_item, actor, 'comment', 'Submitted for manager review.');
  end if;
end;
$$;

revoke all on function public.update_assigned_content(uuid, uuid, text, text, text, text, boolean) from public, anon;
grant execute on function public.update_assigned_content(uuid, uuid, text, text, text, text, boolean) to authenticated;
