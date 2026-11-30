-- Phase 5: learner-facing report access through SECURITY DEFINER functions.
create or replace function public.portal_resolve_learner()
returns table (learner_id uuid, school_id uuid, class_id uuid)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  return query
  select l.id, l.school_id, p.class_id
  from public.learners l
  left join public.learner_class_placements p
    on p.learner_id = l.id and p.ended_at is null
  where l.auth_user_id = auth.uid()
    and l.portal_access_state = 'active'
  limit 1;
end;
$$;

create or replace function public.portal_my_reports()
returns table (
  report_id uuid,
  term_id uuid,
  term_name text,
  academic_year_name text,
  class_name text,
  average numeric,
  "position" integer
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_learner_id uuid;
  v_school_id uuid;
  v_class_id uuid;
begin
  select learner_id, school_id, class_id into v_learner_id, v_school_id, v_class_id
  from public.portal_resolve_learner();
  if v_learner_id is null then
    return;
  end if;

  return query
  with subject_totals as (
    select a.term_id, a.class_id, ar.learner_id,
           sum(coalesce(ar.class_score,0) + coalesce(ar.exam_score,0)) as total,
           count(*) filter (where ar.class_score is not null or ar.exam_score is not null) as subject_count
    from public.assessments a
    join public.assessment_results ar on ar.assessment_id = a.id and ar.school_id = a.school_id
    where a.school_id = v_school_id
      and a.class_id = v_class_id
      and a.framework = 'ges_standard'
    group by a.term_id, a.class_id, ar.learner_id
  ),
  ranked as (
    select term_id, learner_id,
           rank() over (partition by term_id order by total desc) as pos
    from subject_totals
    where subject_count > 0
  )
  select
    rc.id,
    rc.term_id,
    t.name,
    ay.name,
    c.name,
    case when st.subject_count > 0 then st.total / st.subject_count else null end,
    r.pos::integer as "position"
  from public.report_cards rc
  join public.terms t on t.id = rc.term_id and t.school_id = rc.school_id
  join public.academic_years ay on ay.id = rc.academic_year_id and ay.school_id = rc.school_id
  join public.classes c on c.id = rc.class_id and c.school_id = rc.school_id
  left join subject_totals st on st.term_id = rc.term_id and st.learner_id = rc.learner_id
  left join ranked r on r.term_id = rc.term_id and r.learner_id = rc.learner_id
  where rc.learner_id = v_learner_id
    and rc.status = 'confirmed';
end;
$$;

create or replace function public.portal_my_report(p_term_id uuid)
returns uuid
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_learner_id uuid;
  v_report_id uuid;
begin
  select learner_id into v_learner_id from public.portal_resolve_learner();
  if v_learner_id is null then
    return null;
  end if;
  select id into v_report_id
  from public.report_cards
  where learner_id = v_learner_id
    and term_id = p_term_id
    and status = 'confirmed';
  return v_report_id;
end;
$$;

create or replace function public.portal_my_events()
returns table (
  id uuid,
  title text,
  description text,
  event_type text,
  starts_on date,
  ends_on date
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_school_id uuid;
begin
  select school_id into v_school_id from public.portal_resolve_learner();
  if v_school_id is null then
    return;
  end if;
  return query
  select e.id, e.title, e.description, e.event_type, e.starts_on, e.ends_on
  from public.academic_events e
  where e.school_id = v_school_id
  order by e.starts_on asc
  limit 10;
end;
$$;

create or replace function public.portal_my_exam_timetable()
returns table (
  id uuid,
  subject_name text,
  exam_date date,
  start_time time,
  end_time time,
  room_name text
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
  select school_id, class_id into v_school_id, v_class_id from public.portal_resolve_learner();
  if v_school_id is null or v_class_id is null then
    return;
  end if;
  return query
  select s.id, sub.name, s.exam_date, s.start_time, s.end_time, s.room_name
  from public.exam_timetable_slots s
  join public.subjects sub on sub.id = s.subject_id and sub.school_id = s.school_id
  where s.school_id = v_school_id
    and s.class_id = v_class_id
  order by s.exam_date asc, s.start_time asc
  limit 20;
end;
$$;

revoke all on function public.portal_resolve_learner() from public, anon;
grant execute on function public.portal_resolve_learner() to authenticated;
revoke all on function public.portal_my_reports() from public, anon;
grant execute on function public.portal_my_reports() to authenticated;
revoke all on function public.portal_my_report(uuid) from public, anon;
grant execute on function public.portal_my_report(uuid) to authenticated;
revoke all on function public.portal_my_events() from public, anon;
grant execute on function public.portal_my_events() to authenticated;
revoke all on function public.portal_my_exam_timetable() from public, anon;
grant execute on function public.portal_my_exam_timetable() to authenticated;