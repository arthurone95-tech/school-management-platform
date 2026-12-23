-- Clean up subject rows when a class teacher leaves a class.
--
-- `switch_class_teacher` moved the class-teacher row but left the teacher's
-- subject rows behind on the class they left. Those rows no longer describe
-- what the teacher teaches and are not used for access, so they are deleted
-- here. Callers that want subjects in the new class pass them in the JSONB
-- arguments (the administration screen always does).
--
-- This replaces the function from 20261226000001_one_class_teacher.sql; the
-- body is otherwise unchanged.

create or replace function public.switch_class_teacher(
  target_school_id uuid,
  mover_membership_id uuid,
  from_class_id uuid,
  to_class_id uuid,
  mover_subjects jsonb default null,
  other_subjects jsonb default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_mover_row uuid;
  v_other_id uuid;
  v_other_membership uuid;
  v_swapped integer := 0;
  v_subject jsonb;
begin
  if not public.has_school_permission(target_school_id, 'assignment.manage') then
    raise exception 'not permitted';
  end if;
  if from_class_id = to_class_id then
    raise exception 'Choose a different class.';
  end if;
  if not exists (
    select 1 from public.classes
    where school_id = target_school_id and id in (from_class_id, to_class_id)
    having count(*) = 2
  ) then
    raise exception 'One of the classes does not exist in your school.';
  end if;

  select id into v_mover_row
  from public.staff_assignments
  where school_id = target_school_id
    and membership_id = mover_membership_id
    and class_id = from_class_id
    and subject_id is null
    and subject_name is null
  for update;
  if v_mover_row is null then
    raise exception 'This teacher is not the class teacher of the source class.';
  end if;

  select id, membership_id into v_other_id, v_other_membership
  from public.staff_assignments
  where school_id = target_school_id
    and class_id = to_class_id
    and subject_id is null
    and subject_name is null
    and membership_id <> mover_membership_id
  limit 1
  for update;

  if v_other_id is not null then
    -- Re-create the other teacher's class row: a temporary NULL class would
    -- break the target check constraint, and the one-class-teacher index
    -- forbids both rows existing at once.
    delete from public.staff_assignments where id = v_other_id;
    update public.staff_assignments set class_id = to_class_id where id = v_mover_row;
    insert into public.staff_assignments (school_id, membership_id, class_id)
    values (target_school_id, v_other_membership, from_class_id);
    v_swapped := 1;
  else
    update public.staff_assignments set class_id = to_class_id where id = v_mover_row;
  end if;

  -- The mover has left from_class, so their subject rows there are stale.
  delete from public.staff_assignments
  where school_id = target_school_id
    and membership_id = mover_membership_id
    and class_id = from_class_id
    and (subject_id is not null or subject_name is not null);

  -- On a swap the other teacher has left to_class, so their rows there are
  -- stale too.
  if v_swapped = 1 then
    delete from public.staff_assignments
    where school_id = target_school_id
      and membership_id = v_other_membership
      and class_id = to_class_id
      and (subject_id is not null or subject_name is not null);
  end if;

  if mover_subjects is not null then
    delete from public.staff_assignments
    where school_id = target_school_id
      and membership_id = mover_membership_id
      and class_id = to_class_id
      and (subject_id is not null or subject_name is not null);
    for v_subject in select * from jsonb_array_elements(mover_subjects) loop
      insert into public.staff_assignments
        (school_id, membership_id, class_id, subject_id, subject_name)
      values (
        target_school_id,
        mover_membership_id,
        to_class_id,
        nullif(v_subject ->> 'subjectId', '')::uuid,
        nullif(v_subject ->> 'subjectName', '')
      );
    end loop;
  end if;

  if v_swapped = 1 and other_subjects is not null then
    delete from public.staff_assignments
    where school_id = target_school_id
      and membership_id = v_other_membership
      and class_id = from_class_id
      and (subject_id is not null or subject_name is not null);
    for v_subject in select * from jsonb_array_elements(other_subjects) loop
      insert into public.staff_assignments
        (school_id, membership_id, class_id, subject_id, subject_name)
      values (
        target_school_id,
        v_other_membership,
        from_class_id,
        nullif(v_subject ->> 'subjectId', '')::uuid,
        nullif(v_subject ->> 'subjectName', '')
      );
    end loop;
  end if;

  return jsonb_build_object('swapped', v_swapped);
end;
$$;

revoke all on function public.switch_class_teacher(uuid, uuid, uuid, uuid, jsonb, jsonb) from public, anon;
grant execute on function public.switch_class_teacher(uuid, uuid, uuid, uuid, jsonb, jsonb) to authenticated;
grant execute on function public.switch_class_teacher(uuid, uuid, uuid, uuid, jsonb, jsonb) to service_role;
