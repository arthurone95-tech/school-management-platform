-- School owner: tenant ownership, owner permission catalogue, and protection.
--
-- The initial registrant is the school's owner. Ownership is a school-scoped
-- membership, not a platform-wide role: schools.owner_user_id identifies the one
-- user whose school_members row carries the school_owner label. Authority still
-- comes from role_permissions (D-021), so school_owner receives every
-- school_administrator permission plus ownership.manage.
--
-- Existing schools are backfilled from their earliest active administrator and
-- that membership is promoted, so current tenants keep one accountable owner.

alter table public.schools
  add column if not exists owner_user_id uuid references auth.users (id) on delete restrict;

-- Backfill from the earliest active administrator. created_at ties are broken by
-- id so the choice is deterministic and repeatable.
update public.schools s
set owner_user_id = initial.user_id
from (
  select distinct on (m.school_id) m.school_id, m.user_id
  from public.school_members m
  where m.role = 'school_administrator'
    and m.status = 'active'
  order by m.school_id, m.created_at, m.id
) initial
where s.id = initial.school_id
  and s.owner_user_id is null;

update public.school_members m
set role = 'school_owner'
from public.schools s
where s.id = m.school_id
  and s.owner_user_id = m.user_id
  and m.role = 'school_administrator';

-- The catalogue is the source of authority. Add ownership.manage only to the
-- owner role; school_administrator keeps its existing permission set.
insert into public.role_permissions (role, permission)
select 'school_owner', seed.permission
from (
  select rp.permission
  from public.role_permissions rp
  where rp.role = 'school_administrator'
  union
  select 'ownership.manage'
) seed
on conflict (role, permission) do nothing;

-- Only one membership per school may carry the owner role. The trigger below
-- also prevents non-owners from creating/promoting that membership.
create unique index if not exists school_members_one_owner_role
  on public.school_members (school_id)
  where role = 'school_owner';

create or replace function public.is_school_owner(target_school_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.schools s
    where s.id = target_school_id
      and s.owner_user_id = (select auth.uid())
      and exists (
        select 1
        from public.school_members m
        where m.school_id = s.id
          and m.user_id = s.owner_user_id
          and m.role = 'school_owner'
          and m.status = 'active'
      )
  );
$$;

comment on function public.is_school_owner(uuid) is
  'True only when the verified caller is the active school owner. Fails closed.';

-- A SECURITY DEFINER trigger protects ownership even if a future client can
-- reach a table directly. Trusted server code uses the service-role claim, and
-- local migrations run with no request role claim; neither is a browser client.
create or replace function public.protect_school_ownership()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_owner_user_id uuid;
  v_request_role text := current_setting('request.jwt.claim.role', true);
begin
  if coalesce(v_request_role, '') in ('', 'service_role') then
    if TG_OP = 'DELETE' then
      return OLD;
    end if;
    return NEW;
  end if;

  if TG_TABLE_NAME = 'schools' then
    -- There is no client-approved ownership transfer flow. Even the current
    -- owner cannot reassign ownership through a table write; a deliberate
    -- change must be made by trusted provisioning/migration code.
    if TG_OP = 'UPDATE'
       and OLD.owner_user_id is distinct from NEW.owner_user_id then
      raise exception 'School ownership cannot be changed by a client'
        using errcode = '42501';
    end if;
  elsif TG_TABLE_NAME = 'school_members' then
    if TG_OP = 'DELETE' then
      select s.owner_user_id into v_owner_user_id
      from public.schools s
      where s.id = OLD.school_id;

      -- A current owner membership is never deleted: the owner_user_id foreign
      -- key and this guard keep ownership resolvable.
      if OLD.user_id = v_owner_user_id then
        raise exception 'The school owner membership cannot be deleted'
          using errcode = '42501';
      end if;
      if OLD.role = 'school_owner' and not public.is_school_owner(OLD.school_id) then
        raise exception 'Only the school owner can remove an owner membership'
          using errcode = '42501';
      end if;
    elsif TG_OP = 'UPDATE' then
      select s.owner_user_id into v_owner_user_id
      from public.schools s
      where s.id = OLD.school_id;

      -- The current owner cannot be revoked, suspended, downgraded, moved to
      -- another school, or replaced as the user on that membership.
      if OLD.user_id = v_owner_user_id
         and (
           NEW.user_id is distinct from OLD.user_id
           or NEW.school_id is distinct from OLD.school_id
           or NEW.role is distinct from OLD.role
           or NEW.status is distinct from 'active'
         ) then
        raise exception 'The school owner membership is protected'
          using errcode = '42501';
      end if;

      -- The owner label belongs only to schools.owner_user_id. This blocks a
      -- non-owner from promoting themselves or any other member.
      if NEW.role = 'school_owner'
         and NEW.user_id is distinct from v_owner_user_id then
        raise exception 'Only the current school owner may hold the owner role'
          using errcode = '42501';
      end if;
    elsif TG_OP = 'INSERT' then
      select s.owner_user_id into v_owner_user_id
      from public.schools s
      where s.id = NEW.school_id;

      if NEW.role = 'school_owner'
         and NEW.user_id is distinct from v_owner_user_id then
        raise exception 'An owner membership can only be created for the school owner'
          using errcode = '42501';
      end if;
    end if;
  end if;

  if TG_OP = 'DELETE' then
    return OLD;
  end if;
  return NEW;
end;
$$;

drop trigger if exists protect_school_ownership on public.schools;
drop trigger if exists protect_school_ownership on public.school_members;

create trigger protect_school_ownership
  before update on public.schools
  for each row execute function public.protect_school_ownership();

create trigger protect_school_ownership
  before insert or update or delete on public.school_members
  for each row execute function public.protect_school_ownership();

revoke all on function public.is_school_owner(uuid) from public;
revoke all on function public.protect_school_ownership() from public;
grant execute on function public.is_school_owner(uuid) to authenticated, service_role;
