-- Record when an administrator explicitly chooses an assessment framework.
--
-- `schools.assessment_mode` keeps its safe `ges_standard` default so result
-- entry and report paths always have a valid framework. That default cannot
-- tell an explicit GES choice apart from a school that has never opened the
-- setting. This nullable timestamp is the "chosen" marker: null means no
-- administrator has chosen yet, so the dashboard setup prompt stays visible.
alter table public.schools
  add column if not exists assessment_mode_selected_at timestamptz;

comment on column public.schools.assessment_mode_selected_at is
  'When an administrator explicitly selected an assessment framework; null until the first explicit choice.';
