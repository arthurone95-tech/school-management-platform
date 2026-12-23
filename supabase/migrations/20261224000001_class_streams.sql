-- Class streams: several active classes may share one GES level
-- (Basic 4A / Basic 4B), distinguished by a short stream label.
--
-- Ghana's structure is now Basic 1 to Basic 9. The internal level keys for the
-- last three remain jhs1/jhs2/jhs3; only the display names change.

alter table public.classes
  add column if not exists stream text
    check (stream is null or length(btrim(stream)) between 1 and 10);

comment on column public.classes.stream is
  'Optional stream label within a GES level (A, B, Gold...). Null for the base class.';

-- Replace the one-class-per-level index with one that includes the stream.
drop index if exists public.classes_school_ges_level_active_key;
create unique index if not exists classes_school_ges_level_stream_active_key
  on public.classes (
    school_id,
    ges_level,
    coalesce(lower(btrim(stream)), '')
  )
  where ges_level is not null and is_active;

-- Rename the legacy JHS display names to Basic 7-9 (exact match only). Skip a
-- school where the new name is already taken, so the name uniqueness
-- constraint is never violated.
update public.classes c
set name = v.new_name
from (values
  ('jhs1', 'JHS 1', 'Basic 7'),
  ('jhs2', 'JHS 2', 'Basic 8'),
  ('jhs3', 'JHS 3', 'Basic 9')
) as v(level, old_name, new_name)
where c.ges_level = v.level
  and c.name = v.old_name
  and not exists (
    select 1
    from public.classes other
    where other.school_id = c.school_id
      and other.name = v.new_name
  );

-- Provisioning is the single source of truth for the standard class list.
-- Changes in this version:
--   * Basic 7/8/9 display names (internal keys stay jhs1/jhs2/jhs3);
--   * idempotent per level + stream: a base class (no stream) counts as present;
--   * adopts an existing exact-name class that has no ges_level;
--   * callable by the trusted service role from the owner console.
create or replace function public.provision_ges_classes(target_school_id uuid)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_inserted integer := 0;
  v_row record;
  v_adopted boolean;
begin
  -- A signed-in user needs school.manage. The service role (no JWT subject)
  -- is the trusted server path used when the platform owner creates a school.
  if (select auth.uid()) is not null
     and not public.has_school_permission(target_school_id, 'school.manage') then
    raise exception 'not permitted';
  end if;

  for v_row in
    select * from (values
      ('Creche', 'creche', 1),
      ('Nursery 1', 'nursery1', 2),
      ('Nursery 2', 'nursery2', 3),
      ('Kindergarten 1', 'kg1', 4),
      ('Kindergarten 2', 'kg2', 5),
      ('Basic 1', 'basic1', 6),
      ('Basic 2', 'basic2', 7),
      ('Basic 3', 'basic3', 8),
      ('Basic 4', 'basic4', 9),
      ('Basic 5', 'basic5', 10),
      ('Basic 6', 'basic6', 11),
      ('Basic 7', 'jhs1', 12),
      ('Basic 8', 'jhs2', 13),
      ('Basic 9', 'jhs3', 14)
    ) as standard(name, level, sort_order)
  loop
    -- Adopt an existing class that has exactly the standard name but no level
    -- yet, rather than creating a duplicate.
    update public.classes c
    set ges_level = v_row.level,
        sort_order = v_row.sort_order
    where c.school_id = target_school_id
      and c.ges_level is null
      and c.name = v_row.name;
    v_adopted := found;

    if v_adopted then
      continue;
    end if;

    -- "Already present" means an active class at this level with no stream.
    if not exists (
      select 1
      from public.classes c
      where c.school_id = target_school_id
        and c.ges_level = v_row.level
        and c.is_active
        and coalesce(lower(btrim(c.stream)), '') = ''
    ) then
      insert into public.classes (school_id, name, ges_level, sort_order, is_active)
      values (target_school_id, v_row.name, v_row.level, v_row.sort_order, true);
      v_inserted := v_inserted + 1;
    end if;
  end loop;

  insert into public.audit_events (
    school_id, actor_user_id, action, target_table, target_id, details
  )
  values (
    target_school_id, auth.uid(), 'provision_ges_classes', 'classes', target_school_id,
    jsonb_build_object('inserted', v_inserted)
  );

  return v_inserted;
end;
$$;

revoke all on function public.provision_ges_classes(uuid) from public, anon;
grant execute on function public.provision_ges_classes(uuid) to authenticated;
grant execute on function public.provision_ges_classes(uuid) to service_role;
