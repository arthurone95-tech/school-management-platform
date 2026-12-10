-- Exam timetable slots can name a GES/NaCCA subject directly.
--
-- GES subjects are deliberately not rows in public.subjects: staff assignments
-- already record them by name, and the GES preset reads its curriculum from
-- code. Exam slots previously required a subjects row, so a GES-only school
-- (the default) could not add any slot. A slot now stores exactly one of
-- subject_id (a school-defined subject) or subject_name (a GES/NaCCA subject).

alter table public.exam_timetable_slots
  alter column subject_id drop not null;

alter table public.exam_timetable_slots
  add column if not exists subject_name text
    check (subject_name is null or length(btrim(subject_name)) between 1 and 120);

alter table public.exam_timetable_slots
  drop constraint if exists exam_timetable_slots_subject_source_check;

alter table public.exam_timetable_slots
  add constraint exam_timetable_slots_subject_source_check
    check (
      (subject_id is not null and subject_name is null)
      or (subject_id is null and subject_name is not null)
    );

comment on column public.exam_timetable_slots.subject_name is
  'A GES/NaCCA subject named directly because those subjects are not rows in public.subjects. Exactly one of subject_id and subject_name is set.';

create index if not exists exam_timetable_slots_school_name_idx
  on public.exam_timetable_slots (school_id, lower(btrim(subject_name)))
  where subject_name is not null;
