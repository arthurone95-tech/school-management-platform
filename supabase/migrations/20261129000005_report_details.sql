-- Phase 2: report details on the existing report_cards table.
-- Composite foreign keys (S1).
alter table public.report_cards
  add constraint report_cards_id_school_key unique (id, school_id);

alter table public.report_cards
  drop constraint if exists report_cards_learner_id_fkey,
  drop constraint if exists report_cards_class_id_fkey,
  drop constraint if exists report_cards_term_id_fkey;

alter table public.report_cards
  add constraint report_cards_learner_school_fkey
    foreign key (learner_id, school_id) references public.learners (id, school_id) on delete restrict,
  add constraint report_cards_class_school_fkey
    foreign key (class_id, school_id) references public.classes (id, school_id) on delete restrict,
  add constraint report_cards_term_school_fkey
    foreign key (term_id, school_id) references public.terms (id, school_id) on delete restrict;

-- New columns (G1).
alter table public.report_cards
  add column if not exists attendance_present_override integer
    check (attendance_present_override is null or attendance_present_override >= 0),
  add column if not exists attendance_total_override integer
    check (attendance_total_override is null or attendance_total_override >= 0),
  add column if not exists next_term_begins date,
  add column if not exists promotion_decision text
    check (promotion_decision is null or promotion_decision in ('promote','repeat','graduate')),
  add column if not exists framework text,
  add column if not exists framework_snapshot jsonb;

alter table public.report_cards
  add constraint report_cards_attendance_override_check
    check (
      attendance_present_override is null
      or attendance_total_override is null
      or attendance_present_override <= attendance_total_override
    );

alter table public.report_cards
  add constraint report_cards_conduct_len check (conduct is null or length(conduct) <= 100),
  add constraint report_cards_attitude_len check (attitude is null or length(attitude) <= 100),
  add constraint report_cards_interest_len check (interest is null or length(interest) <= 100),
  add constraint report_cards_teacher_remarks_len check (teacher_remarks is null or length(teacher_remarks) <= 500);

-- Class-scoped read (S2).
drop policy if exists report_cards_select_permitted on public.report_cards;
create policy report_cards_select_permitted
  on public.report_cards for select to authenticated
  using (
    public.has_school_permission(school_id, 'report.read')
    or public.can_access_class(school_id, class_id)
  );

-- term_attendance helper.
create or replace function public.term_attendance(
  target_school_id uuid,
  target_learner_id uuid,
  target_term_id uuid
)
returns table (present integer, total integer)
language sql
stable
security definer
set search_path = ''
as $$
  select
    coalesce(sum(case when ar.status in ('present','late') then 1 else 0 end), 0)::integer as present,
    coalesce(count(ar.status), 0)::integer as total
  from public.attendance_sessions s
  join public.attendance_records ar on ar.session_id = s.id
  where s.school_id = target_school_id
    and s.term_id = target_term_id
    and ar.learner_id = target_learner_id;
$$;

revoke all on function public.term_attendance(uuid, uuid, uuid) from public, anon;
grant execute on function public.term_attendance(uuid, uuid, uuid) to authenticated;

-- save_report_details function.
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

  if v_class_id is null or not public.can_access_class(target_school_id, v_class_id) then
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

revoke all on function public.save_report_details(uuid, uuid, uuid, text, text, text, text, text, date, integer, integer, numeric, numeric, numeric) from public, anon;
grant execute on function public.save_report_details(uuid, uuid, uuid, text, text, text, text, text, date, integer, integer, numeric, numeric, numeric) to authenticated;