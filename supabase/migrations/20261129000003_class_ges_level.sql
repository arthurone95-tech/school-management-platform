-- Add GES level key and sort order to classes (Phase 1a).
alter table public.classes
  add column if not exists ges_level text
    check (ges_level in (
      'creche','nursery1','nursery2','kg1','kg2','basic1','basic2','basic3',
      'basic4','basic5','basic6','jhs1','jhs2','jhs3'
    )),
  add column if not exists sort_order integer;

create unique index if not exists classes_school_ges_level_active_key
  on public.classes (school_id, ges_level)
  where ges_level is not null and is_active;

-- Expose the level key through the class-scoped helper used by GES and attendance.
drop function if exists public.accessible_classes(uuid);
create or replace function public.accessible_classes(target_school_id uuid)
returns table (
  class_id uuid,
  class_name text,
  is_active boolean,
  ges_level text
)
language sql
stable
security definer
set search_path = ''
as $$
  select c.id, c.name, c.is_active, c.ges_level
  from public.classes c
  where c.school_id = target_school_id
    and public.can_access_class(target_school_id, c.id)
  order by c.name;
$$;

revoke all on function public.accessible_classes(uuid) from public;
revoke all on function public.accessible_classes(uuid) from anon;
grant execute on function public.accessible_classes(uuid) to authenticated;