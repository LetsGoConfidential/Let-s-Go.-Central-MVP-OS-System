alter table public.org_members
  add column email_task_assignment_notifications boolean not null default true;

create table public.task_assignment_email_outbox (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  recipient_user_id uuid not null,
  recipient_email extensions.citext not null,
  task_id uuid not null,
  task_title text not null,
  task_due_at timestamptz,
  workspace_name text not null,
  status text not null default 'queued' check (status in ('queued', 'processing', 'sent', 'failed')),
  attempt_count integer not null default 0 check (attempt_count between 0 and 5),
  available_at timestamptz not null default now(),
  locked_at timestamptz,
  sent_at timestamptz,
  provider_message_id text,
  error_code text check (error_code is null or length(error_code) <= 80),
  created_at timestamptz not null default now(),
  foreign key (organization_id, task_id)
    references public.tasks(organization_id, id) on delete cascade,
  foreign key (organization_id, recipient_user_id)
    references public.org_members(organization_id, user_id) on delete cascade
);

alter table public.task_assignment_email_outbox enable row level security;
revoke all on public.task_assignment_email_outbox from public, anon, authenticated;
grant all on public.task_assignment_email_outbox to service_role;
create index task_assignment_email_outbox_ready_idx
  on public.task_assignment_email_outbox(status, available_at, created_at);
create index task_assignment_email_outbox_member_idx
  on public.task_assignment_email_outbox(organization_id, recipient_user_id, created_at desc);
create index task_assignment_email_outbox_task_idx
  on public.task_assignment_email_outbox(organization_id, task_id);

create or replace function public.enqueue_task_assignment_email()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  recipient_email text;
  workspace_label text;
  email_enabled boolean;
begin
  if new.assignee_id is null then return new; end if;
  if tg_op = 'UPDATE' and new.assignee_id is not distinct from old.assignee_id then return new; end if;

  select u.email, m.email_task_assignment_notifications, o.name
    into recipient_email, email_enabled, workspace_label
  from public.org_members m
  join auth.users u on u.id = m.user_id
  join public.organizations o on o.id = m.organization_id
  where m.organization_id = new.organization_id
    and m.user_id = new.assignee_id
    and m.status = 'active'
    and m.role <> 'client';

  if recipient_email is null or not coalesce(email_enabled, false) then return new; end if;

  insert into public.task_assignment_email_outbox (
    organization_id, recipient_user_id, recipient_email, task_id,
    task_title, task_due_at, workspace_name
  ) values (
    new.organization_id, new.assignee_id, recipient_email::extensions.citext, new.id,
    new.title, new.due_at, workspace_label
  );
  return new;
end;
$$;
revoke all on function public.enqueue_task_assignment_email() from public, anon, authenticated;

create trigger enqueue_task_assignment_email
after insert or update of assignee_id on public.tasks
for each row execute function public.enqueue_task_assignment_email();

create or replace function public.set_task_assignment_email_preference(target_org uuid, enabled boolean)
returns boolean language plpgsql security definer set search_path = '' as $$
declare actor_id uuid := auth.uid();
begin
  if actor_id is null then raise exception 'Authentication required' using errcode = '28000'; end if;
  update public.org_members
  set email_task_assignment_notifications = enabled
  where organization_id = target_org and user_id = actor_id and status = 'active';
  if not found then raise exception 'Active workspace membership required' using errcode = '42501'; end if;
  return true;
end;
$$;
revoke all on function public.set_task_assignment_email_preference(uuid, boolean) from public, anon;
grant execute on function public.set_task_assignment_email_preference(uuid, boolean) to authenticated;

create or replace function public.claim_task_assignment_emails(batch_size integer default 20)
returns setof public.task_assignment_email_outbox
language plpgsql security definer set search_path = '' as $$
begin
  if coalesce(auth.jwt() ->> 'role', '') <> 'service_role' then
    raise exception 'Service role required' using errcode = '42501';
  end if;
  return query
  with candidates as (
    select e.id
    from public.task_assignment_email_outbox e
    where e.attempt_count < 5
      and ((e.status = 'queued' and e.available_at <= now())
        or (e.status = 'processing' and e.locked_at < now() - interval '10 minutes'))
    order by e.available_at, e.created_at
    for update skip locked
    limit least(greatest(coalesce(batch_size, 20), 1), 50)
  )
  update public.task_assignment_email_outbox e
  set status = 'processing', attempt_count = e.attempt_count + 1, locked_at = now(), error_code = null
  from candidates c
  where e.id = c.id
  returning e.*;
end;
$$;
revoke all on function public.claim_task_assignment_emails(integer) from public, anon, authenticated;
grant execute on function public.claim_task_assignment_emails(integer) to service_role;

create or replace function public.finish_task_assignment_email(
  target_email uuid, provider_success boolean, provider_id text default null, failure_code text default null
)
returns boolean language plpgsql security definer set search_path = '' as $$
declare email_row public.task_assignment_email_outbox%rowtype;
begin
  if coalesce(auth.jwt() ->> 'role', '') <> 'service_role' then
    raise exception 'Service role required' using errcode = '42501';
  end if;
  select * into email_row from public.task_assignment_email_outbox where id = target_email for update;
  if email_row.id is null or email_row.status <> 'processing' then return false; end if;

  if provider_success then
    update public.task_assignment_email_outbox
    set status = 'sent', sent_at = now(), locked_at = null,
      provider_message_id = left(provider_id, 200), error_code = null
    where id = target_email;
  else
    update public.task_assignment_email_outbox
    set status = case when attempt_count >= 5 then 'failed' else 'queued' end,
      available_at = case when attempt_count >= 5 then available_at
        else now() + make_interval(mins => least(60, (power(2, greatest(attempt_count - 1, 0)))::integer)) end,
      locked_at = null, error_code = left(coalesce(failure_code, 'provider-error'), 80)
    where id = target_email;
  end if;
  return true;
end;
$$;
revoke all on function public.finish_task_assignment_email(uuid, boolean, text, text) from public, anon, authenticated;
grant execute on function public.finish_task_assignment_email(uuid, boolean, text, text) to service_role;
