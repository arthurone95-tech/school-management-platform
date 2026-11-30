-- Corrective migration for 20261129000003..9 (found by two-school review).
-- Safe to run after those migrations; every statement is create-or-replace or
-- an idempotent grant. Do not edit the earlier migrations.
--
-- 1. term_attendance had no permission check: any signed-in user could read any
--    school's learner attendance counts.
-- 2. portal_my_reports failed at run time ("term_id is ambiguous") and ranked a
--    learner against their CURRENT class instead of the class on the report.
-- 3. portal_my_exam_timetable showed DRAFT schedules to learners.
-- 4. portal_my_events showed the oldest ten events, including past ones.
-- 5. The three Phase 8 tables had RLS policies but no table grants, unlike every
--    other table in this schema.

-- 1. term_attendance --------------------------------------------------------
drop function if exists public.term_attendance(uuid, uuid, uuid);
create function public.term_attendance(
  target_school_id uuid,
  target_learner_id uuid,
  target_term_id uuid
)
returns table (present integer, total integer)
language plpgsql
stable
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_role text := coalesce(
    nullif(current_setting('request.jwt.claim.role', true), ''),
    nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role',
    ''
  );
begin
  -- Trusted server code (service role) assembles reports after its own checks.
  -- Everyone else must be the learner, a report reader, or a teacher of the
  -- learner's current class, and only inside their own school.
  if v_role <> 'service_role' then
    if not (
      public.has_school_permission(target_school_id, 'report.read')
      or exists (
        select 1 from public.learners l
        where l.id = target_learner_id
          and l.school_id = target_school_id
          and l.auth_user_id = auth.uid()
      )
      or exists (
        select 1 from public.learner_class_placements p
        where p.learner_id = target_learner_id
          and p.school_id = target_school_id
          and p.ended_at is null
          and public.can_access_class(target_school_id, p.class_id)
      )
    ) then
      return;
    end if;
  end if;

  return query
  select
    coalesce(sum(case when ar.status in ('present', 'late') then 1 else 0 end), 0)::integer,
    coalesce(count(ar.status), 0)::integer
  from public.attendance_sessions s
  join public.attendance_records ar
    on ar.session_id = s.id and ar.school_id = s.school_id
  where s.school_id = target_school_id
    and s.term_id = target_term_id
    and ar.learner_id = target_learner_id;
end;
$$;

revoke all on function public.term_attendance(uuid, uuid, uuid) from public, anon;
grant execute on function public.term_attendance(uuid, uuid, uuid) to authenticated, service_role;

-- 2. portal_my_reports ------------------------------------------------------
drop function if exists public.portal_my_reports();
create function public.portal_my_reports()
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
#variable_conflict use_column
declare
  v_learner_id uuid;
  v_school_id uuid;
begin
  select r.learner_id, r.school_id into v_learner_id, v_school_id
  from public.portal_resolve_learner() r;
  if v_learner_id is null then
    return;
  end if;

  return query
  with mine as (
    select rc.id as rc_id, rc.term_id as rc_term_id, rc.academic_year_id as rc_year_id,
           rc.class_id as rc_class_id
    from public.report_cards rc
    where rc.learner_id = v_learner_id
      and rc.school_id = v_school_id
      and rc.status = 'confirmed'
  ),
  subject_totals as (
    select a.term_id as st_term_id, a.class_id as st_class_id, ar.learner_id as st_learner_id,
           sum(coalesce(ar.class_score, 0) + coalesce(ar.exam_score, 0)) as total,
           count(*) filter (where ar.class_score is not null or ar.exam_score is not null) as subject_count
    from public.assessments a
    join public.assessment_results ar
      on ar.assessment_id = a.id and ar.school_id = a.school_id
    where a.school_id = v_school_id
      and a.framework = 'ges_standard'
      and exists (
        select 1 from mine m
        where m.rc_term_id = a.term_id and m.rc_class_id = a.class_id
      )
    group by a.term_id, a.class_id, ar.learner_id
  ),
  ranked as (
    select s.st_term_id, s.st_class_id, s.st_learner_id,
           rank() over (partition by s.st_term_id, s.st_class_id order by s.total desc) as pos
    from subject_totals s
    where s.subject_count > 0
  )
  select
    m.rc_id,
    m.rc_term_id,
    t.name,
    ay.name,
    c.name,
    case when me.subject_count > 0 then round(me.total / me.subject_count, 1) else null end,
    rk.pos::integer
  from mine m
  join public.terms t on t.id = m.rc_term_id and t.school_id = v_school_id
  join public.academic_years ay on ay.id = m.rc_year_id and ay.school_id = v_school_id
  join public.classes c on c.id = m.rc_class_id and c.school_id = v_school_id
  left join subject_totals me
    on me.st_term_id = m.rc_term_id and me.st_class_id = m.rc_class_id
   and me.st_learner_id = v_learner_id
  left join ranked rk
    on rk.st_term_id = m.rc_term_id and rk.st_class_id = m.rc_class_id
   and rk.st_learner_id = v_learner_id
  order by t.starts_on desc;
end;
$$;

revoke all on function public.portal_my_reports() from public, anon;
grant execute on function public.portal_my_reports() to authenticated;

-- 3. portal_my_exam_timetable: never show draft schedules --------------------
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
  select r.school_id, r.class_id into v_school_id, v_class_id
  from public.portal_resolve_learner() r;
  if v_school_id is null or v_class_id is null then
    return;
  end if;
  return query
  select s.id, sub.name, s.exam_date, s.start_time, s.end_time, s.room_name
  from public.exam_timetable_slots s
  join public.exam_schedules es
    on es.id = s.exam_schedule_id and es.school_id = s.school_id
  join public.subjects sub
    on sub.id = s.subject_id and sub.school_id = s.school_id
  where s.school_id = v_school_id
    and s.class_id = v_class_id
    and es.status <> 'DRAFT'
    and s.exam_date >= current_date
  order by s.exam_date asc, s.start_time asc
  limit 20;
end;
$$;

-- 4. portal_my_events: upcoming only ---------------------------------------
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
  select r.school_id into v_school_id from public.portal_resolve_learner() r;
  if v_school_id is null then
    return;
  end if;
  return query
  select e.id, e.title, e.description, e.event_type, e.starts_on, e.ends_on
  from public.academic_events e
  where e.school_id = v_school_id
    and e.ends_on >= current_date
  order by e.starts_on asc
  limit 10;
end;
$$;

-- 5. Table grants for the Phase 8 tables (RLS still decides every row) -------
revoke all on public.class_subjects from anon;
revoke all on public.school_report_settings from anon;
revoke all on public.framework_versions from anon;
grant select, insert, update, delete on public.class_subjects to authenticated;
grant select, insert, update on public.school_report_settings to authenticated;
grant select, insert, update on public.framework_versions to authenticated;
grant all on public.class_subjects to service_role;
grant all on public.school_report_settings to service_role;
grant all on public.framework_versions to service_role;
