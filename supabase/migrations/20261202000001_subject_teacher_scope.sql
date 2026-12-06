-- Subject teachers and class teachers (Ghana practice).
--
-- A teacher assigned to a class WITHOUT a subject is that class's class
-- teacher: they compile the whole report (every subject, conduct, remarks,
-- promotion) and enter the marks handed over by subject teachers. A teacher
-- assigned to a class WITH a subject is recorded as teaching that subject in
-- that class, but that subject assignment gives NO access to enter, see or
-- change class data; it is only a record of what they teach.
--
-- Before this migration any assignment in a class gave access to every subject
-- in it. GES subjects are not rows in public.subjects, so an assignment can name
-- a GES subject directly with subject_name.

alter table public.staff_assignments
  add column subject_name text
    check (subject_name is null or length(btrim(subject_name)) between 1 and 120);

alter table public.staff_assignments
  drop constraint staff_assignments_target_check;
alter table public.staff_assignments
  add constraint staff_assignments_target_check
    check (class_id is not null or subject_id is not null or subject_name is not null),
  add constraint staff_assignments_subject_one_check
    check (subject_id is null or subject_name is null),
  add constraint staff_assignments_subject_name_class_check
    check (subject_name is null or class_id is not null);

drop index public.staff_assignments_unique_idx;
create unique index staff_assignments_unique_idx
  on public.staff_assignments (
    membership_id,
    coalesce(class_id, '00000000-0000-0000-0000-000000000000'::uuid),
    coalesce(subject_id, '00000000-0000-0000-0000-000000000000'::uuid),
    coalesce(lower(btrim(subject_name)), '')
  );

-- Class teacher: holds the school-wide report permission, or has a class-wide
-- assignment (no subject) for that class.
create or replace function public.is_class_teacher(
  target_school_id uuid,
  target_class_id uuid
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.has_school_permission(target_school_id, 'attendance.report')
    or exists (
      select 1
      from public.school_members m
      join public.staff_assignments a
        on a.membership_id = m.id and a.school_id = m.school_id
      where m.school_id = target_school_id
        and m.user_id = (select auth.uid())
        and m.status = 'active'
        and a.class_id = target_class_id
        and a.subject_id is null
        and a.subject_name is null
    );
$$;

-- Only a class-wide assignment (no subject) gives class access. A subject
-- assignment is a teaching record only and grants no class data access.
create or replace function public.can_access_class(
  target_school_id uuid, target_class_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.has_school_permission(target_school_id, 'attendance.report')
    or exists (
      select 1
      from public.school_members m
      join public.staff_assignments a
        on a.membership_id = m.id and a.school_id = m.school_id
      where m.school_id = target_school_id
        and m.user_id = (select auth.uid())
        and m.status = 'active'
        and a.class_id = target_class_id
        and a.subject_id is null
        and a.subject_name is null
    );
$$;

revoke all on function public.is_class_teacher(uuid, uuid) from public, anon;
revoke all on function public.can_access_class(uuid, uuid) from public, anon;
grant execute on function public.is_class_teacher(uuid, uuid) to authenticated;
grant execute on function public.can_access_class(uuid, uuid) to authenticated;

-- Report details and report cards belong to the class teacher.
create or replace function public.save_report_details(
  target_school_id uuid,
  target_learner_id uuid,
  target_term_id uuid,
  p_conduct text,
  p_attitude text,
  p_interest text,
  p_teacher_remarks text,
  p_promotion_decision text,
  p_next_term_begins date,
  p_attendance_present_override integer,
  p_attendance_total_override integer,
  p_fee_arrears numeric,
  p_next_term_fee numeric,
  p_total_balance numeric
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_class_id uuid;
  v_academic_year_id uuid;
  v_report_id uuid;
begin
  if not public.has_school_permission(target_school_id, 'result.record') then
    raise exception 'not permitted';
  end if;

  select class_id into v_class_id
  from public.learner_class_placements
  where learner_id = target_learner_id
    and school_id = target_school_id
    and ended_at is null
  limit 1;

  if v_class_id is null or not public.is_class_teacher(target_school_id, v_class_id) then
    raise exception 'not permitted';
  end if;

  select academic_year_id into v_academic_year_id
  from public.terms
  where id = target_term_id and school_id = target_school_id;

  if exists (
    select 1 from public.report_cards
    where school_id = target_school_id
      and learner_id = target_learner_id
      and term_id = target_term_id
      and status = 'confirmed'
  ) then
    raise exception 'confirmed report is read-only';
  end if;

  insert into public.report_cards (
    school_id, learner_id, class_id, term_id, academic_year_id,
    conduct, attitude, interest, teacher_remarks, promotion_decision,
    next_term_begins, attendance_present_override, attendance_total_override,
    fee_arrears, next_term_fee, total_balance
  )
  values (
    target_school_id, target_learner_id, v_class_id, target_term_id, v_academic_year_id,
    p_conduct, p_attitude, p_interest, p_teacher_remarks, p_promotion_decision,
    p_next_term_begins, p_attendance_present_override, p_attendance_total_override,
    p_fee_arrears, p_next_term_fee, p_total_balance
  )
  on conflict (school_id, learner_id, term_id) do update set
    class_id = excluded.class_id,
    academic_year_id = excluded.academic_year_id,
    conduct = excluded.conduct,
    attitude = excluded.attitude,
    interest = excluded.interest,
    teacher_remarks = excluded.teacher_remarks,
    promotion_decision = excluded.promotion_decision,
    next_term_begins = excluded.next_term_begins,
    attendance_present_override = excluded.attendance_present_override,
    attendance_total_override = excluded.attendance_total_override,
    fee_arrears = excluded.fee_arrears,
    next_term_fee = excluded.next_term_fee,
    total_balance = excluded.total_balance;

  select id into v_report_id
  from public.report_cards
  where school_id = target_school_id
    and learner_id = target_learner_id
    and term_id = target_term_id;

  return v_report_id;
end;
$$;

drop policy if exists report_cards_select_permitted on public.report_cards;
create policy report_cards_select_permitted
  on public.report_cards for select to authenticated
  using (
    public.has_school_permission(school_id, 'report.read')
    or public.is_class_teacher(school_id, class_id)
  );
