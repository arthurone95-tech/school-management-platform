-- Phase 1b: idempotent GES class provisioning.
create or replace function public.provision_ges_classes(target_school_id uuid)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_inserted integer := 0;
  v_row record;
begin
  if not public.has_school_permission(target_school_id, 'school.manage') then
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
      ('JHS 1', 'jhs1', 12),
      ('JHS 2', 'jhs2', 13),
      ('JHS 3', 'jhs3', 14)
    ) as standard(name, level, sort_order)
  loop
    if not exists (
      select 1 from public.classes c
      where c.school_id = target_school_id
        and (c.name = v_row.name or c.ges_level = v_row.level)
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