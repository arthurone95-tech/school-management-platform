-- Academic integrity hardening (D-044)
--
-- The interface now has one source of truth for examinations: the term's
-- examination window. This migration makes the database agree with that:
--   * calendar events no longer use an EXAM type;
--   * term windows cannot contradict the term dates;
--   * sibling terms cannot occupy each other's vacations;
--   * each term has at most one exam schedule, and its dates follow the term.
--
-- Existing rows are normalized first so the new constraints can be validated.
-- The owner confirmed that pre-launch test data does not need to be preserved.

-- ---------------------------------------------------------------------------
-- 1. Academic events: convert any legacy EXAM rows, then tighten the type list
-- ---------------------------------------------------------------------------

update public.academic_events
set event_type = 'GENERAL'
where event_type = 'EXAM';

alter table public.academic_events
  drop constraint if exists academic_events_event_type_check;

alter table public.academic_events
  add constraint academic_events_event_type_check
  check (
    event_type in (
      'GENERAL',
      'HOLIDAY',
      'MIDTERM',
      'MEETING',
      'SPORTS',
      'CULTURAL',
      'OTHER'
    )
  );

-- ---------------------------------------------------------------------------
-- 2. Terms: normalize windows that older rules allowed, then constrain them
-- ---------------------------------------------------------------------------

update public.terms
set vacation_start = null,
    vacation_end = null
where (
    vacation_start is not null
    and (
      vacation_start < ends_on
      or vacation_start > ends_on + 1
    )
  )
  or (
    vacation_end is not null
    and (
      vacation_end < ends_on
      or (
        vacation_start is not null
        and vacation_end < vacation_start
      )
    )
  );

update public.terms
set exam_start = null,
    exam_end = null
where (
    exam_start is not null
    and (exam_start < starts_on or exam_start > ends_on)
  )
  or (
    exam_end is not null
    and (exam_end < starts_on or exam_end > ends_on)
  )
  or (
    exam_start is not null
    and exam_end is not null
    and exam_end < exam_start
  );

-- Clear a vacation that already collides with a sibling term; the trigger below
-- prevents new collisions.
update public.terms t
set vacation_start = null,
    vacation_end = null
where t.vacation_start is not null
  and t.vacation_end is not null
  and exists (
    select 1
    from public.terms s
    where s.school_id = t.school_id
      and s.academic_year_id = t.academic_year_id
      and s.id <> t.id
      and t.vacation_start <= s.ends_on
      and s.starts_on <= t.vacation_end
  );

alter table public.terms
  add constraint terms_vacation_window_check
  check (
    (
      vacation_start is null
      or (vacation_start >= ends_on and vacation_start <= ends_on + 1)
    )
    and (
      vacation_end is null
      or (
        vacation_end >= ends_on
        and (vacation_start is null or vacation_end >= vacation_start)
      )
    )
  );

alter table public.terms
  add constraint terms_exam_window_check
  check (
    (
      exam_start is null
      or (exam_start >= starts_on and exam_start <= ends_on)
    )
    and (
      exam_end is null
      or (exam_end >= starts_on and exam_end <= ends_on)
    )
    and (
      exam_start is null
      or exam_end is null
      or exam_end >= exam_start
    )
  );

-- ---------------------------------------------------------------------------
-- 3. Exam timetable status: the interface uses DRAFT and PUBLISHED only
-- ---------------------------------------------------------------------------

update public.exam_schedules
set status = 'DRAFT'
where status not in ('DRAFT', 'PUBLISHED');

alter table public.exam_schedules
  drop constraint if exists exam_schedules_status_check;

alter table public.exam_schedules
  add constraint exam_schedules_status_check
  check (status in ('DRAFT', 'PUBLISHED'));

-- ---------------------------------------------------------------------------
-- 4. Exam timetables: remove unusable schedules, merge duplicates, then keep
--    exactly one schedule per term
-- ---------------------------------------------------------------------------

-- A schedule cannot exist without its term's examination window.
delete from public.exam_schedules es
using public.terms t
where t.id = es.term_id
  and t.school_id = es.school_id
  and (t.exam_start is null or t.exam_end is null);

-- Keep the schedule holding the most slots; the oldest wins a tie.
create temporary table _exam_schedule_keeper as
with slot_counts as (
  select exam_schedule_id, count(*)::int as slot_count
  from public.exam_timetable_slots
  group by exam_schedule_id
),
ranked as (
  select
    es.id,
    es.school_id,
    es.term_id,
    row_number() over (
      partition by es.school_id, es.term_id
      order by coalesce(sc.slot_count, 0) desc, es.created_at asc, es.id asc
    ) as place
  from public.exam_schedules es
  left join slot_counts sc on sc.exam_schedule_id = es.id
)
select id, school_id, term_id
from ranked
where place = 1;

update public.exam_timetable_slots s
set exam_schedule_id = k.id
from public.exam_schedules es
join _exam_schedule_keeper k
  on k.school_id = es.school_id
  and k.term_id = es.term_id
where s.exam_schedule_id = es.id
  and es.id <> k.id;

delete from public.exam_schedules es
using _exam_schedule_keeper k
where es.school_id = k.school_id
  and es.term_id = k.term_id
  and es.id <> k.id;

drop table _exam_schedule_keeper;

-- The term's examination window is authoritative for the schedule dates.
update public.exam_schedules es
set starts_on = t.exam_start,
    ends_on = t.exam_end,
    updated_at = now()
from public.terms t
where t.id = es.term_id
  and t.school_id = es.school_id
  and (
    es.starts_on <> t.exam_start
    or es.ends_on <> t.exam_end
  );

-- Slots that fall outside the term's examination window are no longer valid.
delete from public.exam_timetable_slots s
using public.exam_schedules es
join public.terms t
  on t.id = es.term_id
  and t.school_id = es.school_id
where s.exam_schedule_id = es.id
  and (s.exam_date < t.exam_start or s.exam_date > t.exam_end);

-- Remove exact duplicate sittings created by merged schedules.
delete from public.exam_timetable_slots a
using public.exam_timetable_slots b
where a.id > b.id
  and a.school_id = b.school_id
  and a.exam_schedule_id = b.exam_schedule_id
  and a.subject_id = b.subject_id
  and a.class_id = b.class_id
  and a.exam_date = b.exam_date
  and a.start_time = b.start_time
  and a.end_time = b.end_time
  and a.room_name is not distinct from b.room_name
  and a.supervisor_id is not distinct from b.supervisor_id;

create unique index if not exists exam_schedules_one_per_term_idx
  on public.exam_schedules (school_id, term_id);

-- ---------------------------------------------------------------------------
-- 5. Database guards: sibling terms and exam schedules follow the same rules
-- ---------------------------------------------------------------------------

create or replace function public.enforce_term_calendar()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  sibling record;
begin
  for sibling in
    select
      t.id,
      t.name,
      t.starts_on,
      t.ends_on,
      t.vacation_start,
      t.vacation_end
    from public.terms t
    where t.school_id = new.school_id
      and t.academic_year_id = new.academic_year_id
      and t.id <> new.id
  loop
    if sibling.vacation_start is not null
      and sibling.vacation_end is not null
      and new.starts_on <= sibling.vacation_end
      and sibling.vacation_start <= new.ends_on
    then
      raise exception
        'This term overlaps %''s vacation (% to %). Adjust the term dates or that vacation period.',
        sibling.name, sibling.vacation_start, sibling.vacation_end;
    end if;

    if new.vacation_start is not null
      and new.vacation_end is not null
      and new.vacation_start <= sibling.ends_on
      and sibling.starts_on <= new.vacation_end
    then
      raise exception
        'This vacation overlaps % (% to %). Adjust the vacation or term dates.',
        sibling.name, sibling.starts_on, sibling.ends_on;
    end if;
  end loop;

  return new;
end;
$$;

drop trigger if exists terms_calendar_guard on public.terms;
create trigger terms_calendar_guard
  before insert or update of
    starts_on,
    ends_on,
    vacation_start,
    vacation_end,
    exam_start,
    exam_end,
    academic_year_id
  on public.terms
  for each row execute function public.enforce_term_calendar();

create or replace function public.enforce_exam_schedule_dates()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  term_exam_start date;
  term_exam_end date;
begin
  select t.exam_start, t.exam_end
  into term_exam_start, term_exam_end
  from public.terms t
  where t.id = new.term_id
    and t.school_id = new.school_id;

  if term_exam_start is null or term_exam_end is null then
    raise exception
      'Set the examination dates on the term before creating its timetable.';
  end if;

  if new.starts_on <> term_exam_start or new.ends_on <> term_exam_end then
    raise exception
      'The examination timetable must match the term window (% to %).',
      term_exam_start, term_exam_end;
  end if;

  return new;
end;
$$;

drop trigger if exists exam_schedules_term_window_guard on public.exam_schedules;
create trigger exam_schedules_term_window_guard
  before insert or update of term_id, starts_on, ends_on
  on public.exam_schedules
  for each row execute function public.enforce_exam_schedule_dates();

create or replace function public.sync_exam_schedule_dates()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.exam_start is null or new.exam_end is null then
    delete from public.exam_schedules
    where school_id = new.school_id
      and term_id = new.id;
  else
    update public.exam_schedules
    set starts_on = new.exam_start,
        ends_on = new.exam_end,
        updated_at = now()
    where school_id = new.school_id
      and term_id = new.id
      and (starts_on <> new.exam_start or ends_on <> new.exam_end);
  end if;

  return new;
end;
$$;

drop trigger if exists terms_sync_exam_schedule_dates on public.terms;
create trigger terms_sync_exam_schedule_dates
  after update of exam_start, exam_end
  on public.terms
  for each row execute function public.sync_exam_schedule_dates();

revoke all on function public.enforce_term_calendar() from public, anon, authenticated;
revoke all on function public.enforce_exam_schedule_dates() from public, anon, authenticated;
revoke all on function public.sync_exam_schedule_dates() from public, anon, authenticated;
