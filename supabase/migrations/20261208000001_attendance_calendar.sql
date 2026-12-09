-- Attendance calendar integration.
--
-- 1. class_roster now returns gender, so a teacher's register can be split into
--    boys and girls without granting learner.read.
-- 2. academic_events gains a MIDTERM type; HOLIDAY and MIDTERM are the
--    non-school event types.
-- 3. Attendance readers can list the school's non-school days for a date range
--    without widening table access to the calendar, and can read the term
--    calendar for "Times Open" without `academic.read`.
-- 4. A register can no longer be opened, updated or marked on a non-school day,
--    and that lock is enforced in the database, not only in application code.
--
-- Everyday and midterm breaks are per-date: only the closed weekdays are
-- skipped, so the rest of that week stays open for marking.

begin;

-- ---------------------------------------------------------------------------
-- 1. class_roster: add gender
-- ---------------------------------------------------------------------------

drop function if exists public.class_roster(uuid, uuid);

create function public.class_roster(
  target_school_id uuid,
  target_class_id uuid
)
returns table (
  learner_id uuid,
  registration_number text,
  full_name text,
  gender text
)
language sql
stable
security definer
set search_path = ''
as $$
  select l.id,
         l.registration_number,
         btrim(l.first_name || ' ' || l.last_name) as full_name,
         l.gender
  from public.learner_class_placements p
  join public.learners l
    on l.id = p.learner_id
   and l.school_id = p.school_id
  where p.school_id = target_school_id
    and p.class_id = target_class_id
    and p.ended_at is null
    and l.status = 'active'
    and public.can_access_class(target_school_id, target_class_id)
  order by l.last_name, l.first_name, l.id;
$$;

comment on function public.class_roster(uuid, uuid) is
  'Current active learners of one class the caller may access: id, registration number, name and gender only. Grants a teacher the roster for their own classes without learner.read.';

revoke all on function public.class_roster(uuid, uuid) from public;
revoke all on function public.class_roster(uuid, uuid) from anon;
grant execute on function public.class_roster(uuid, uuid) to authenticated;
grant execute on function public.class_roster(uuid, uuid) to service_role;

-- ---------------------------------------------------------------------------
-- 1b. attendance_terms: the school's term calendar for attendance readers
-- ---------------------------------------------------------------------------

-- A teacher holds attendance.read but deliberately no academic.read, so the
-- terms table is invisible to them. The weekly book still needs the term dates
-- for "Times Open", so expose only the calendar fields behind attendance.read.
create or replace function public.attendance_terms(target_school_id uuid)
returns table (
  term_id uuid,
  term_name text,
  academic_year_name text,
  starts_on date,
  ends_on date,
  is_current boolean,
  status text
)
language sql
stable
security definer
set search_path = ''
as $$
  select t.id,
         t.name,
         y.name,
         t.starts_on,
         t.ends_on,
         t.is_current,
         t.status
  from public.terms t
  join public.academic_years y
    on y.id = t.academic_year_id
   and y.school_id = t.school_id
  where t.school_id = target_school_id
    and public.has_school_permission(target_school_id, 'attendance.read')
  order by y.starts_on desc, t.starts_on;
$$;

comment on function public.attendance_terms(uuid) is
  'Term names and dates for callers with attendance.read, so a teacher can compute Times Open without academic.read.';

revoke all on function public.attendance_terms(uuid) from public;
revoke all on function public.attendance_terms(uuid) from anon;
grant execute on function public.attendance_terms(uuid) to authenticated;
grant execute on function public.attendance_terms(uuid) to service_role;

-- ---------------------------------------------------------------------------
-- 2. academic_events: MIDTERM type and a lookup index
-- ---------------------------------------------------------------------------

alter table public.academic_events
  drop constraint if exists academic_events_event_type_check;

alter table public.academic_events
  add constraint academic_events_event_type_check
  check (
    event_type in (
      'GENERAL', 'HOLIDAY', 'MIDTERM', 'EXAM',
      'MEETING', 'SPORTS', 'CULTURAL', 'OTHER'
    )
  );

create index if not exists academic_events_school_dates_idx
  on public.academic_events (school_id, starts_on, ends_on);

-- ---------------------------------------------------------------------------
-- 3. Non-school day helpers
-- ---------------------------------------------------------------------------

create or replace function public.is_non_school_day(
  target_school_id uuid,
  target_date date
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select
    (
      public.has_school_permission(target_school_id, 'attendance.read')
      or public.has_school_permission(target_school_id, 'attendance.record')
    )
    and exists (
      select 1
      from public.academic_events e
      where e.school_id = target_school_id
        and e.event_type in ('HOLIDAY', 'MIDTERM')
        and target_date between e.starts_on and e.ends_on
    );
$$;

comment on function public.is_non_school_day(uuid, date) is
  'True when the date falls inside a HOLIDAY or MIDTERM event for the school, for a caller with attendance.read or attendance.record.';

create or replace function public.is_non_school_attendance_session(
  target_school_id uuid,
  target_session_id uuid
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.attendance_sessions s
    where s.id = target_session_id
      and s.school_id = target_school_id
      and public.is_non_school_day(s.school_id, s.session_date)
  );
$$;

comment on function public.is_non_school_attendance_session(uuid, uuid) is
  'True when the session''s own date is a school non-school day.';

-- A per-date view of the school calendar for attendance readers. Each closed
-- date is returned once per covering event, so a register can show its label.
create or replace function public.attendance_non_school_days(
  target_school_id uuid,
  range_start date,
  range_end date
)
returns table (
  day date,
  kind text,
  title text
)
language sql
stable
security definer
set search_path = ''
as $$
  select gs.day::date as day,
         lower(e.event_type) as kind,
         e.title
  from public.academic_events e
  cross join lateral generate_series(
    greatest(e.starts_on, range_start),
    least(e.ends_on, range_end),
    interval '1 day'
  ) as gs(day)
  where e.school_id = target_school_id
    and e.event_type in ('HOLIDAY', 'MIDTERM')
    and range_end >= range_start
    and public.has_school_permission(target_school_id, 'attendance.read')
  order by 1, 3;
$$;

comment on function public.attendance_non_school_days(uuid, date, date) is
  'HOLIDAY and MIDTERM dates in a range, for callers with attendance.read. Returns kind holiday|midterm and the event title.';

revoke all on function public.is_non_school_day(uuid, date) from public;
revoke all on function public.is_non_school_day(uuid, date) from anon;
grant execute on function public.is_non_school_day(uuid, date) to authenticated;
grant execute on function public.is_non_school_day(uuid, date) to service_role;

revoke all on function public.is_non_school_attendance_session(uuid, uuid) from public;
revoke all on function public.is_non_school_attendance_session(uuid, uuid) from anon;
grant execute on function public.is_non_school_attendance_session(uuid, uuid) to authenticated;
grant execute on function public.is_non_school_attendance_session(uuid, uuid) to service_role;

revoke all on function public.attendance_non_school_days(uuid, date, date) from public;
revoke all on function public.attendance_non_school_days(uuid, date, date) from anon;
grant execute on function public.attendance_non_school_days(uuid, date, date) to authenticated;
grant execute on function public.attendance_non_school_days(uuid, date, date) to service_role;

-- ---------------------------------------------------------------------------
-- 4. Lock non-school days in the policies
-- ---------------------------------------------------------------------------

drop policy if exists attendance_sessions_insert_recorders
  on public.attendance_sessions;
create policy attendance_sessions_insert_recorders
  on public.attendance_sessions for insert to authenticated
  with check (
    public.has_school_permission(school_id, 'attendance.record')
    and public.can_access_class(school_id, class_id)
    and not public.is_non_school_day(school_id, session_date)
  );

drop policy if exists attendance_sessions_update_recorders
  on public.attendance_sessions;
create policy attendance_sessions_update_recorders
  on public.attendance_sessions for update to authenticated
  using (
    public.has_school_permission(school_id, 'attendance.record')
    and public.can_access_class(school_id, class_id)
    and not public.is_non_school_day(school_id, session_date)
  )
  with check (
    public.has_school_permission(school_id, 'attendance.record')
    and public.can_access_class(school_id, class_id)
    and not public.is_non_school_day(school_id, session_date)
  );

drop policy if exists attendance_records_insert_recorders
  on public.attendance_records;
create policy attendance_records_insert_recorders
  on public.attendance_records for insert to authenticated
  with check (
    public.has_school_permission(school_id, 'attendance.record')
    and public.can_access_attendance_session(school_id, session_id)
    and not public.is_non_school_attendance_session(school_id, session_id)
  );

drop policy if exists attendance_records_update_recorders
  on public.attendance_records;
create policy attendance_records_update_recorders
  on public.attendance_records for update to authenticated
  using (
    public.has_school_permission(school_id, 'attendance.record')
    and public.can_access_attendance_session(school_id, session_id)
    and not public.is_non_school_attendance_session(school_id, session_id)
  )
  with check (
    public.has_school_permission(school_id, 'attendance.record')
    and public.can_access_attendance_session(school_id, session_id)
    and not public.is_non_school_attendance_session(school_id, session_id)
  );

commit;
