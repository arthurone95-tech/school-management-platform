-- Server-side read-only/licence write gate (Batch 2).
-- school_write_allowed() is the single source of truth for whether a school may
-- perform a normal (non-export/erasure) write. It is used by RLS helpers.

create or replace function public.school_write_allowed(
  target_school_id uuid,
  required_permission text default null
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select
    case
      when s.id is null then false
      -- Approved data-rights operations remain available even when read-only.
      when required_permission = 'learner.erase' then true
      when required_permission like '%.read' then true
      when required_permission like '%.export' then true
      when coalesce(s.read_only, false) then false
      when s.subscription_status in ('expired', 'suspended', 'cancelled') then false
      when s.licence_expires_on is not null and s.licence_expires_on < current_date then false
      else true
    end
  from public.schools s
  where s.id = target_school_id;
$$;

comment on function public.school_write_allowed(uuid, text) is
  'Returns whether a school may perform a normal write. Read-only/expired/suspended/cancelled schools still allow approved export/erasure/read permissions.';

revoke all on function public.school_write_allowed(uuid, text) from public, anon;
grant execute on function public.school_write_allowed(uuid, text) to authenticated;
grant execute on function public.school_write_allowed(uuid, text) to service_role;

-- Recreate has_school_permission with the same signature/behavior, plus write gating.
create or replace function public.has_school_permission(
  target_school_id uuid,
  required_permission text
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.school_members m
    join public.role_permissions rp on rp.role = m.role
    where m.school_id = target_school_id
      and m.user_id = (select auth.uid())
      and m.status = 'active'
      and rp.permission = required_permission
  )
  and public.school_write_allowed(target_school_id, required_permission);
$$;

comment on function public.has_school_permission(uuid, text) is
  'True only when the caller has an active membership of the school, their role grants the permission, and the school write/licence gate allows the operation. Fail closed.';

revoke all on function public.has_school_permission(uuid, text) from public, anon;
grant execute on function public.has_school_permission(uuid, text) to authenticated;
grant execute on function public.has_school_permission(uuid, text) to service_role;

-- Licence columns on `schools` are platform-owner data. A school administrator
-- with `school.manage` may edit ordinary school settings, but must never be
-- able to raise their own learner limit, clear read-only, or extend expiry.
create or replace function public.protect_school_licence_columns()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_request_role text := current_setting('request.jwt.claim.role', true);
begin
  -- Trusted server code (service role) and migrations may change the licence.
  if coalesce(v_request_role, '') in ('', 'service_role') then
    return new;
  end if;

  if new.plan_name is distinct from old.plan_name
     or new.learner_limit is distinct from old.learner_limit
     or new.subscription_status is distinct from old.subscription_status
     or new.licence_expires_on is distinct from old.licence_expires_on
     or new.read_only is distinct from old.read_only then
    raise exception 'School licence settings can only be changed by the platform owner'
      using errcode = '42501';
  end if;

  return new;
end;
$$;

comment on function public.protect_school_licence_columns() is
  'Prevents school administrators from changing licence columns on schools; only service role/migrations may.';

drop trigger if exists protect_school_licence_columns on public.schools;
create trigger protect_school_licence_columns
  before update on public.schools
  for each row execute function public.protect_school_licence_columns();

revoke all on function public.protect_school_licence_columns() from public, anon, authenticated, service_role;

-- Active learner count for a school, readable by any active member (including
-- while read-only) without exposing learner rows. Returns null for non-members.
create or replace function public.school_active_learner_count(target_school_id uuid)
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when public.is_school_member(target_school_id) then (
      select count(*)::int
      from public.learners l
      where l.school_id = target_school_id
        and l.status = 'active'
    )
    else null
  end;
$$;

comment on function public.school_active_learner_count(uuid) is
  'Number of active learners in a school. Null unless the caller is an active member. Available in read-only mode.';

revoke all on function public.school_active_learner_count(uuid) from public, anon;
grant execute on function public.school_active_learner_count(uuid) to authenticated;
grant execute on function public.school_active_learner_count(uuid) to service_role;

-- Learner limit guard for direct DB writes (defense in depth).
-- Blocks only inserts that create an active learner and updates that move a
-- learner from inactive -> active when the school is read-only/expired/over
-- limit. Never blocks deactivation or updates that keep a learner inactive.
create or replace function public.enforce_school_learner_limit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  active_count integer;
  school_limit integer;
  is_read_only boolean;
  status_text text;
  expires_on date;
  becomes_active boolean;
begin
  -- Treat an active learner moved to another school as a new active learner.
  becomes_active := coalesce(new.status, 'active') = 'active'
    and (
      tg_op = 'INSERT'
      or coalesce(old.status, 'active') <> 'active'
      or old.school_id is distinct from new.school_id
    );

  -- Only guard when creating a new active learner / reactivating.
  if not becomes_active then
    return new;
  end if;

  select s.learner_limit, coalesce(s.read_only, false), s.subscription_status, s.licence_expires_on
    into school_limit, is_read_only, status_text, expires_on
  from public.schools s
  where s.id = new.school_id
  for update;

  if not found then
    raise exception 'School not found.' using errcode = '23503';
  end if;

  if is_read_only or status_text in ('expired', 'suspended', 'cancelled') or (expires_on is not null and expires_on < current_date) then
    raise exception 'This school is in read-only mode. Contact the platform owner.'
      using errcode = 'P0001', detail = 'subscription_read_only';
  end if;

  if school_limit is not null then
    select count(*) into active_count
    from public.learners l
    where l.school_id = new.school_id
      and l.status = 'active'
      and l.id <> coalesce(new.id, '00000000-0000-0000-0000-000000000000'::uuid);

    if active_count >= school_limit then
      raise exception 'Learner limit reached for this school plan.'
        using errcode = 'P0001', detail = 'learner_limit_reached';
    end if;
  end if;

  return new;
end;
$$;

comment on function public.enforce_school_learner_limit() is
  'Blocks active learner inserts/reactivations when read-only/expired or when active learner limit is reached. Never blocks deactivation or inactive stays.';

drop trigger if exists enforce_school_learner_limit on public.learners;
create trigger enforce_school_learner_limit
  before insert or update of status, school_id on public.learners
  for each row execute function public.enforce_school_learner_limit();

revoke all on function public.enforce_school_learner_limit() from public, anon, authenticated, service_role;
