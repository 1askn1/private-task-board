-- 已有任务看板的一次性升级：member → master、紧急禁用和受控恢复。
-- 执行后运行 scripts/migrate-master-account.mjs 迁移 Auth 登录邮箱；密码与 UUID 不变。
begin;

alter table public.profiles drop constraint if exists profiles_username_check;
alter table public.profiles drop constraint if exists profiles_role_check;
update public.profiles set username = 'master', role = 'master' where username = 'member' or role = 'member';
alter table public.profiles add constraint profiles_username_check check (username in ('owner', 'master', 'agent'));
alter table public.profiles add constraint profiles_role_check check (role in ('owner', 'master', 'agent'));

alter table public.settings add column if not exists site_disabled boolean not null default false;
alter table public.settings add column if not exists disabled_by uuid references public.profiles(id);
alter table public.settings add column if not exists disabled_at timestamptz;

create or replace function public.site_is_disabled()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((select site_disabled from public.settings where id = 1), false);
$$;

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

revoke all on function public.set_site_disabled(boolean) from public, anon;
grant execute on function public.set_site_disabled(boolean) to authenticated;

commit;
