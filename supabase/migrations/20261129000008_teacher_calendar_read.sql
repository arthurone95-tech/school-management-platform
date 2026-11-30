-- Phase 7: let teachers read the school calendar and exam schedules for their classes.
drop policy if exists academic_events_select_permitted on public.academic_events;
create policy academic_events_select_permitted
  on public.academic_events for select to authenticated
  using (
    public.has_school_permission(school_id, 'academic.read')
    or public.has_school_permission(school_id, 'assessment.read')
  );

drop policy if exists exam_schedules_select_permitted on public.exam_schedules;
create policy exam_schedules_select_permitted
  on public.exam_schedules for select to authenticated
  using (
    public.has_school_permission(school_id, 'academic.read')
    or public.has_school_permission(school_id, 'assessment.read')
  );

drop policy if exists exam_timetable_slots_select_permitted on public.exam_timetable_slots;
create policy exam_timetable_slots_select_permitted
  on public.exam_timetable_slots for select to authenticated
  using (
    public.has_school_permission(school_id, 'academic.read')
    or public.has_school_permission(school_id, 'assessment.read')
  );