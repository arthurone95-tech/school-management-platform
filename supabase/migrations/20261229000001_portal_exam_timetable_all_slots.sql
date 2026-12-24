-- Show every published examination slot for the learner's current class, not
-- only future ones. Administrators set slots against the term's examination
-- window; once published, learners need to see the full schedule for their
-- class (including sittings that have already taken place).
--
-- Draft schedules stay hidden, and the school/class boundary is still enforced
-- by portal_resolve_learner().

drop function if exists public.portal_my_exam_timetable();

create function public.portal_my_exam_timetable()
returns table (
  id uuid,
  subject_name text,
  exam_date date,
  start_time time,
  end_time time,
  room_name text,
  supervisor_name text
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_school_id uuid;
  v_class_id uuid;
begin
  select r.school_id, r.class_id into v_school_id, v_class_id
  from public.portal_resolve_learner() r;
  if v_school_id is null or v_class_id is null then
    return;
  end if;
  return query
  select
    s.id,
    coalesce(sub.name, s.subject_name),
    s.exam_date,
    s.start_time,
    s.end_time,
    s.room_name,
    nullif(
      btrim(
        coalesce(sm.first_name, '') || ' ' || coalesce(sm.last_name, '')
      ),
      ''
    )
  from public.exam_timetable_slots s
  join public.exam_schedules es
    on es.id = s.exam_schedule_id and es.school_id = s.school_id
  left join public.subjects sub
    on sub.id = s.subject_id and sub.school_id = s.school_id
  left join public.school_members sm
    on sm.id = s.supervisor_id and sm.school_id = s.school_id
  where s.school_id = v_school_id
    and s.class_id = v_class_id
    and es.status <> 'DRAFT'
  order by s.exam_date asc, s.start_time asc
  limit 100;
end;
$$;

revoke all on function public.portal_my_exam_timetable() from public, anon;
grant execute on function public.portal_my_exam_timetable() to authenticated;
