-- Migration: 20261230000002_report_submission_placement_lookup
--
-- Fixes report card submission failing for class teachers with the false error
-- "That learner is not currently in a class."
--
-- Root cause: the submit route (src/app/api/staff/results/ges/report/submit)
-- read `learner_class_placements` directly using the teacher's session client.
-- That table's RLS policy requires `learner.read`, which teachers deliberately
-- do not have (they hold `result.record` but not `learner.read`). RLS hid every
-- row from the teacher, the route saw "no row", and it reported the learner as
-- unassigned.
--
-- The learner was never unassigned. The route was using the wrong kind of
-- lookup.
--
-- Fix: add a narrowly-gated SECURITY DEFINER helper that returns the learner's
-- active class_id only when the caller has result.record AND is that class's
-- assigned class teacher (the same check submit_report_card already performs
-- internally). The submit route calls this helper instead of reading the table
-- directly. School isolation, class-teacher authorization, and the existing
-- validation chain are all preserved.

create or replace function public.current_class_for_report(
  target_school_id uuid,
  target_learner_id uuid
)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select p.class_id
  from public.learner_class_placements p
  where p.school_id = target_school_id
    and p.learner_id = target_learner_id
    and p.ended_at is null
    and public.has_school_permission(target_school_id, 'result.record')
    and public.is_assigned_class_teacher(target_school_id, p.class_id)
  limit 1;
$$;

comment on function public.current_class_for_report(uuid, uuid) is
  'Returns the learner''s active class_id only when the caller holds result.record and is that class''s assigned class teacher. Replaces a direct read of learner_class_placements that RLS hides from teachers (they do not have learner.read).';

revoke all on function public.current_class_for_report(uuid, uuid) from public, anon;
grant execute on function public.current_class_for_report(uuid, uuid) to authenticated;