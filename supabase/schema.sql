-- 在 Supabase SQL Editor 中一次性执行。 Service Role Key 不需要写入此文件。
create extension if not exists pgcrypto;

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  username text not null unique check (username in ('owner', 'master', 'agent')),
  role text not null check (role in ('owner', 'master', 'agent')),
  created_at timestamptz not null default now()
);

create table if not exists public.tasks (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(trim(title)) between 1 and 160),
  details text not null check (char_length(trim(details)) > 0),
  priority text not null default 'medium' check (priority in ('high', 'medium', 'low')),
  status text not null default 'pending' check (status in ('pending', 'in_progress', 'blocked', 'done')),
  due_at timestamptz,
  estimated_cost numeric(12,2) not null default 0 check (estimated_cost >= 0),
  deliverable_type text not null check (char_length(trim(deliverable_type)) > 0),
  creator_id uuid not null references public.profiles(id),
  assignee_id uuid references public.profiles(id),
  created_at timestamptz not null default now(),
  started_at timestamptz,
  completed_at timestamptz,
  result text,
  delivery_url text,
  blocked_reason text,
  needs_confirmation boolean not null default false,
  archived_at timestamptz,
  constraint done_requires_result check (
    status <> 'done' or (result is not null and char_length(trim(result)) > 0 and completed_at is not null)
  ),
  constraint blocked_requires_reason check (
    status <> 'blocked' or (blocked_reason is not null and char_length(trim(blocked_reason)) > 0)
  )
);

create table if not exists public.comments (
  id uuid primary key default gen_random_uuid(),
  task_id uuid not null references public.tasks(id) on delete cascade,
  author_id uuid not null references public.profiles(id),
  body text not null check (char_length(trim(body)) between 1 and 5000),
  kind text not null default 'comment' check (kind in ('comment', 'progress')),
  created_at timestamptz not null default now()
);

create table if not exists public.task_events (
  id uuid primary key default gen_random_uuid(),
  task_id uuid not null references public.tasks(id) on delete cascade,
  actor_id uuid references public.profiles(id) on delete set null,
  action text not null,
  from_status text check (from_status is null or from_status in ('pending', 'in_progress', 'blocked', 'done')),
  to_status text check (to_status is null or to_status in ('pending', 'in_progress', 'blocked', 'done')),
  note text,
  created_at timestamptz not null default now()
);

create table if not exists public.settings (
  id smallint primary key default 1 check (id = 1),
  budget numeric(12,2) not null default 0 check (budget >= 0),
  agent_settings jsonb not null default '{"instructions":"只认领信息完整且无需人工确认的任务；完成前必须填写真实交付结果。","auto_claim":false}'::jsonb,
  updated_by uuid references public.profiles(id),
  updated_at timestamptz not null default now(),
  site_disabled boolean not null default false,
  disabled_by uuid references public.profiles(id),
  disabled_at timestamptz
);

create index if not exists tasks_status_idx on public.tasks(status) where archived_at is null;
create index if not exists tasks_creator_idx on public.tasks(creator_id);
create index if not exists tasks_assignee_idx on public.tasks(assignee_id);
create index if not exists tasks_due_idx on public.tasks(due_at);
create index if not exists comments_task_idx on public.comments(task_id, created_at desc);
create index if not exists task_events_task_idx on public.task_events(task_id, created_at desc);

-- security definer 避免 profiles 的 RLS 自引用递归；只返回当前登录者角色。
create or replace function public.current_role()
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select role from public.profiles where id = (select auth.uid());
$$;

create or replace function public.is_owner()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(public.current_role() = 'owner', false);
$$;

create or replace function public.site_is_disabled()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((select site_disabled from public.settings where id = 1), false);
$$;

-- owner / agent 可紧急禁用；只有 owner 可恢复。RPC 不向 agent 开放其他设置。
create or replace function public.set_site_disabled(disabled boolean)
returns public.settings
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor_role text;
  result public.settings;
begin
  actor_role := public.current_role();
  if actor_role not in ('owner', 'agent') or (not disabled and actor_role <> 'owner') then
    raise exception '没有修改网站启用状态的权限';
  end if;
  update public.settings set
    site_disabled = disabled,
    disabled_by = case when disabled then auth.uid() else null end,
    disabled_at = case when disabled then now() else null end,
    updated_by = auth.uid(),
    updated_at = now()
  where id = 1
  returning * into result;
  if result.id is null then raise exception '网站设置尚未初始化'; end if;
  return result;
end;
$$;

-- 在 RLS 之外再限制不同角色可修改的列，避免 agent/master 构造任意更新请求。
create or replace function public.guard_task_update()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if not public.is_owner() and new.id is distinct from old.id then
    raise exception '不能修改任务 ID';
  end if;
  if public.current_role() = 'agent' then
    if old.assignee_id is not null and old.assignee_id is distinct from auth.uid() then
      raise exception '只能更新自己已认领的任务';
    end if;
    if new.title is distinct from old.title
      or new.details is distinct from old.details
      or new.priority is distinct from old.priority
      or new.due_at is distinct from old.due_at
      or new.estimated_cost is distinct from old.estimated_cost
      or new.deliverable_type is distinct from old.deliverable_type
      or new.creator_id is distinct from old.creator_id
      or new.created_at is distinct from old.created_at
      or new.needs_confirmation is distinct from old.needs_confirmation
      or new.archived_at is distinct from old.archived_at then
      raise exception 'agent 只能更新执行字段';
    end if;
  elsif public.current_role() = 'master' then
    if old.creator_id = auth.uid() then
      if new.status is distinct from old.status
        or new.assignee_id is distinct from old.assignee_id
        or new.creator_id is distinct from old.creator_id
        or new.created_at is distinct from old.created_at
        or new.started_at is distinct from old.started_at
        or new.completed_at is distinct from old.completed_at
        or new.result is distinct from old.result
        or new.delivery_url is distinct from old.delivery_url
        or new.blocked_reason is distinct from old.blocked_reason
        or new.archived_at is distinct from old.archived_at then
        raise exception 'master 只能编辑自己任务的基本字段';
      end if;
    elsif new.id is distinct from old.id
      or new.title is distinct from old.title
      or new.details is distinct from old.details
      or new.status is distinct from old.status
      or new.due_at is distinct from old.due_at
      or new.estimated_cost is distinct from old.estimated_cost
      or new.deliverable_type is distinct from old.deliverable_type
      or new.creator_id is distinct from old.creator_id
      or new.assignee_id is distinct from old.assignee_id
      or new.created_at is distinct from old.created_at
      or new.started_at is distinct from old.started_at
      or new.completed_at is distinct from old.completed_at
      or new.result is distinct from old.result
      or new.delivery_url is distinct from old.delivery_url
      or new.blocked_reason is distinct from old.blocked_reason
      or new.needs_confirmation is distinct from old.needs_confirmation
      or new.archived_at is distinct from old.archived_at then
      raise exception 'master 对他人任务只能调整优先级';
    end if;
  elsif not public.is_owner() then
    raise exception '没有修改任务的权限';
  end if;

  if new.status = 'done' and (new.result is null or char_length(trim(new.result)) = 0 or new.completed_at is null) then
    raise exception '完成任务必须填写真实结果和完成时间';
  end if;
  if new.status = 'blocked' and (new.blocked_reason is null or char_length(trim(new.blocked_reason)) = 0) then
    raise exception '受阻任务必须填写原因';
  end if;
  return new;
end;
$$;

drop trigger if exists tasks_guard_update on public.tasks;
create trigger tasks_guard_update
before update on public.tasks
for each row execute function public.guard_task_update();

create or replace function public.record_task_event()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    insert into public.task_events(task_id, actor_id, action, from_status, to_status)
    values (new.id, auth.uid(), '创建任务', null, new.status);
  elsif old.status is distinct from new.status then
    insert into public.task_events(task_id, actor_id, action, from_status, to_status, note)
    values (
      new.id, auth.uid(),
      case when old.assignee_id is null and new.assignee_id = auth.uid() then '认领任务' else '更新状态' end,
      old.status, new.status, coalesce(new.blocked_reason, new.result)
    );
  else
    insert into public.task_events(task_id, actor_id, action, from_status, to_status, note)
    values (
      new.id, auth.uid(),
      case
        when new.archived_at is distinct from old.archived_at then '更新归档'
        when new.priority is distinct from old.priority then '调整优先级'
        else '更新任务'
      end,
      old.status, new.status,
      case when new.priority is distinct from old.priority then old.priority || ' → ' || new.priority else null end
    );
  end if;
  return new;
end;
$$;

drop trigger if exists tasks_record_event on public.tasks;
create trigger tasks_record_event
after insert or update on public.tasks
for each row execute function public.record_task_event();

create or replace function public.record_comment_event()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_status text;
begin
  select status into current_status from public.tasks where id = new.task_id;
  insert into public.task_events(task_id, actor_id, action, from_status, to_status, note)
  values (new.task_id, new.author_id, case when new.kind = 'progress' then '记录进度' else '添加评论' end, current_status, current_status, new.body);
  return new;
end;
$$;

drop trigger if exists comments_record_event on public.comments;
create trigger comments_record_event
after insert on public.comments
for each row execute function public.record_comment_event();

alter table public.profiles enable row level security;
alter table public.tasks enable row level security;
alter table public.comments enable row level security;
alter table public.task_events enable row level security;
alter table public.settings enable row level security;

drop policy if exists profiles_select on public.profiles;
create policy profiles_select on public.profiles for select to authenticated
using (public.is_owner() or not public.site_is_disabled() or id = (select auth.uid()));

drop policy if exists tasks_select on public.tasks;
create policy tasks_select on public.tasks for select to authenticated
using (public.is_owner() or not public.site_is_disabled());

drop policy if exists tasks_insert on public.tasks;
create policy tasks_insert on public.tasks for insert to authenticated
with check (
  not public.site_is_disabled()
  and public.current_role() in ('owner', 'master')
  and creator_id = (select auth.uid())
  and status = 'pending'
  and assignee_id is null
  and started_at is null
  and completed_at is null
  and result is null
  and blocked_reason is null
  and archived_at is null
);

drop policy if exists tasks_update on public.tasks;
create policy tasks_update on public.tasks for update to authenticated
using (
  public.is_owner()
  or (
    not public.site_is_disabled()
    and (
      public.current_role() = 'master'
      or (public.current_role() = 'agent' and (assignee_id = (select auth.uid()) or (assignee_id is null and status = 'pending')))
    )
  )
)
with check (
  public.is_owner()
  or (
    not public.site_is_disabled()
    and (
      public.current_role() = 'master'
      or (public.current_role() = 'agent' and assignee_id = (select auth.uid()))
    )
  )
);

drop policy if exists tasks_delete on public.tasks;
create policy tasks_delete on public.tasks for delete to authenticated using (public.is_owner());

drop policy if exists comments_select on public.comments;
create policy comments_select on public.comments for select to authenticated
using (public.is_owner() or not public.site_is_disabled());

drop policy if exists comments_insert on public.comments;
create policy comments_insert on public.comments for insert to authenticated
with check (
  not public.site_is_disabled()
  and author_id = (select auth.uid())
  and (kind = 'comment' or (kind = 'progress' and public.current_role() in ('owner', 'agent')))
);

drop policy if exists events_select on public.task_events;
create policy events_select on public.task_events for select to authenticated
using (public.is_owner() or not public.site_is_disabled());

drop policy if exists settings_select on public.settings;
create policy settings_select on public.settings for select to authenticated using (true);

drop policy if exists settings_update on public.settings;
create policy settings_update on public.settings for update to authenticated
using (public.is_owner())
with check (public.is_owner() and id = 1 and updated_by = (select auth.uid()));

-- 不授予 anon 任何业务表权限。 authenticated 也只能执行上述策略允许的操作。
revoke all on table public.profiles, public.tasks, public.comments, public.task_events, public.settings from anon;
grant select on table public.profiles, public.task_events to authenticated;
grant select, insert, update, delete on table public.tasks to authenticated;
grant select, insert on table public.comments to authenticated;
grant select, update on table public.settings to authenticated;
-- 仅本机初始化脚本使用的高权限角色需要写入权限；anon / authenticated 不获得这些额外权限。
grant all on table public.profiles, public.tasks, public.comments, public.task_events, public.settings to service_role;
revoke all on function public.record_task_event() from public;
revoke all on function public.record_comment_event() from public;
revoke all on function public.set_site_disabled(boolean) from public, anon;
grant execute on function public.set_site_disabled(boolean) to authenticated;

insert into public.settings(id, budget) values (1, 0) on conflict (id) do nothing;
