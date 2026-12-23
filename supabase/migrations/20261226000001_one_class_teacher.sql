-- One class teacher per class.
--
-- A class may have many subject rows and many staff members, but only one
-- class-teacher row (class_id set, subject_id and subject_name null). Switching
-- teachers now always swaps the two, never adds a second one.
--
-- Existing duplicates are normalised first: the oldest row per class is kept
-- and the rest are removed (the audit trigger records each removal).

delete from public.staff_assignments sa
using (
  select
    id,
    row_number() over (
      partition by school_id, class_id
      order by created_at, id
    ) as rn
  from public.staff_assignments
  where class_id is not null
    and subject_id is null
    and subject_name is null
) ranked
where sa.id = ranked.id
  and ranked.rn > 1;

create unique index if not exists staff_assignments_one_class_teacher_idx
  on public.staff_assignments (school_id, class_id)
  where class_id is not null
    and subject_id is null
    and subject_name is null;

-- The switch is one atomic operation: moving two class teachers between classes
-- cannot be done with separate requests without a moment where the one-teacher
-- index is violated. Subjects are passed as JSONB arrays of
-- {"subjectId": uuid|null, "subjectName": text|null}; NULL means "keep/move the
-- existing rows", an empty array means "all subjects".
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
