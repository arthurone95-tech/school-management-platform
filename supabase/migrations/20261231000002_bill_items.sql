-- Configurable report-card bill items.
--
-- Schools keep two fixed bill rows (Fee arrears, Next term fee). Up to four
-- optional bill rows are configurable per school (labels only). Per-student
-- amounts for those optional rows are stored on report_cards. The total is
-- computed as arrears + next term fee + optional item amounts (arrears treated
-- as a positive amount) and stored in total_balance for compatibility.
--
-- Existing schools keep the previous four hardcoded labels as editable defaults
-- so existing report cards keep their current labels until an administrator
-- changes them.

alter table public.schools
  add column if not exists bill_optional_items jsonb not null
    default '["School Fees","Motivational Fees","Maintenance Fees","First Aid"]'::jsonb;

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'schools_bill_optional_items_check'
  ) then
    alter table public.schools
      add constraint schools_bill_optional_items_check
      check (
        jsonb_typeof(bill_optional_items) = 'array'
        and jsonb_array_length(bill_optional_items) <= 4
      );
  end if;
end $$;

alter table public.report_cards
  add column if not exists bill_item_1_amount numeric,
  add column if not exists bill_item_2_amount numeric,
  add column if not exists bill_item_3_amount numeric,
  add column if not exists bill_item_4_amount numeric;

-- Replace save_report_details to accept optional bill item amounts and to
-- compute/store total_balance server-side.
drop function if exists public.save_report_details(uuid, uuid, uuid, text, text, text, text, text, date, integer, integer, numeric, numeric, numeric);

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
  p_bill_item_1_amount numeric,
  p_bill_item_2_amount numeric,
  p_bill_item_3_amount numeric,
  p_bill_item_4_amount numeric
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
  v_status text;
  v_total numeric;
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

  if v_class_id is null
     or not public.is_assigned_class_teacher(target_school_id, v_class_id) then
    raise exception 'not permitted';
  end if;

  select academic_year_id into v_academic_year_id
  from public.terms
  where id = target_term_id and school_id = target_school_id;

  if v_academic_year_id is null then
    raise exception 'term_school_fkey';
  end if;

  select status into v_status
  from public.report_cards
  where school_id = target_school_id
    and learner_id = target_learner_id
    and term_id = target_term_id
  for update;

  if v_status = 'confirmed' then
    raise exception 'confirmed report is read-only';
  end if;
  if v_status = 'pending' then
    raise exception 'submitted report is awaiting review';
  end if;

  v_total := coalesce(abs(p_fee_arrears), 0)
    + coalesce(p_next_term_fee, 0)
    + coalesce(p_bill_item_1_amount, 0)
    + coalesce(p_bill_item_2_amount, 0)
    + coalesce(p_bill_item_3_amount, 0)
    + coalesce(p_bill_item_4_amount, 0);

  insert into public.report_cards (
    school_id, learner_id, class_id, term_id, academic_year_id,
    status,
    conduct, attitude, interest, teacher_remarks, promotion_decision,
    next_term_begins, attendance_present_override, attendance_total_override,
    fee_arrears, next_term_fee, total_balance,
    bill_item_1_amount, bill_item_2_amount, bill_item_3_amount, bill_item_4_amount
  )
  values (
    target_school_id, target_learner_id, v_class_id, target_term_id, v_academic_year_id,
    'draft',
    p_conduct, p_attitude, p_interest, p_teacher_remarks, p_promotion_decision,
    p_next_term_begins, p_attendance_present_override, p_attendance_total_override,
    p_fee_arrears, p_next_term_fee, v_total,
    p_bill_item_1_amount, p_bill_item_2_amount, p_bill_item_3_amount, p_bill_item_4_amount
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
    total_balance = excluded.total_balance,
    bill_item_1_amount = excluded.bill_item_1_amount,
    bill_item_2_amount = excluded.bill_item_2_amount,
    bill_item_3_amount = excluded.bill_item_3_amount,
    bill_item_4_amount = excluded.bill_item_4_amount;

  select id into v_report_id
  from public.report_cards
  where school_id = target_school_id
    and learner_id = target_learner_id
    and term_id = target_term_id;

  return v_report_id;
end;
$$;

revoke all on function public.save_report_details(uuid, uuid, uuid, text, text, text, text, text, date, integer, integer, numeric, numeric, numeric, numeric, numeric, numeric) from public, anon;
grant execute on function public.save_report_details(uuid, uuid, uuid, text, text, text, text, text, date, integer, integer, numeric, numeric, numeric, numeric, numeric, numeric) to authenticated;
