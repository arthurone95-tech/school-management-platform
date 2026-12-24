-- Teacher submission and administrator approval workflow for report cards.
-- Migration: 20261230000001_report_card_review_workflow.sql
--
-- Status meanings (UI labels in parentheses):
--   draft     (In progress)  teacher is still entering scores or report details
--   pending   (Pending)      teacher submitted to the school administrator
--   confirmed (Approved)     administrator approved and endorsed the signature
--   declined  (Declined)     administrator returned it for correction
--
-- `confirmed` is deliberately kept as the approved value so the student portal
-- (`portal_my_reports`, `portal_my_report`) and promotions continue to treat
-- only approved report cards as published.

alter table public.report_cards
  drop constraint if exists report_cards_status_check;

alter table public.report_cards
  add constraint report_cards_status_check
    check (status in ('draft', 'pending', 'confirmed', 'declined'));

alter table public.report_cards
  add column if not exists submission_count integer not null default 0
    check (submission_count >= 0),
  add column if not exists submitted_at timestamptz,
  add column if not exists declined_at timestamptz,
  add column if not exists declined_by uuid references auth.users (id) on delete restrict,
  add column if not exists declined_reason text
    check (declined_reason is null or length(declined_reason) <= 500);

-- Existing approved cards have already been through the old confirmation step.
update public.report_cards
   set submission_count = 1,
       submitted_at = coalesce(confirmed_at, created_at)
 where status = 'confirmed'
   and submission_count = 0;

create index if not exists report_cards_status_school_idx
  on public.report_cards (school_id, term_id, status);

-- Strictly the assigned class teacher (no school-wide administrator shortcut).
create or replace function public.is_assigned_class_teacher(
  target_school_id uuid,
  target_class_id uuid
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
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

revoke all on function public.is_assigned_class_teacher(uuid, uuid) from public, anon;
grant execute on function public.is_assigned_class_teacher(uuid, uuid) to authenticated;

-- Saving details is the class teacher's job and is blocked once submitted or approved.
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
  v_status text;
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

  insert into public.report_cards (
    school_id, learner_id, class_id, term_id, academic_year_id,
    status,
    conduct, attitude, interest, teacher_remarks, promotion_decision,
    next_term_begins, attendance_present_override, attendance_total_override,
    fee_arrears, next_term_fee, total_balance
  )
  values (
    target_school_id, target_learner_id, v_class_id, target_term_id, v_academic_year_id,
    'draft',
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

-- Submits the same report card for administrator review. A decline/resubmit
-- cycle updates the existing row and increments submission_count; it never
-- creates a duplicate.
create or replace function public.submit_report_card(
  target_school_id uuid,
  target_learner_id uuid,
  target_term_id uuid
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
  v_card public.report_cards%rowtype;
  v_missing text := '';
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

  select * into v_card
  from public.report_cards
  where school_id = target_school_id
    and learner_id = target_learner_id
    and term_id = target_term_id
  for update;

  v_report_id := v_card.id;
  v_status := v_card.status;

  if v_status = 'confirmed' then
    raise exception 'confirmed report is read-only';
  end if;
  if v_status = 'pending' then
    raise exception 'report is already pending review';
  end if;

  -- Required report details must be saved before a teacher can submit. Subject
  -- scores are checked by the submitting API against the class's official sheet.
  if v_card.conduct is null or btrim(v_card.conduct) = '' then
    v_missing := v_missing || ', Conduct';
  end if;
  if v_card.attitude is null or btrim(v_card.attitude) = '' then
    v_missing := v_missing || ', Attitude';
  end if;
  if v_card.interest is null or btrim(v_card.interest) = '' then
    v_missing := v_missing || ', Interest';
  end if;
  if v_card.teacher_remarks is null or btrim(v_card.teacher_remarks) = '' then
    v_missing := v_missing || ', Class teacher remarks';
  end if;
  if v_card.promotion_decision is null or btrim(v_card.promotion_decision) = '' then
    v_missing := v_missing || ', Promotion decision';
  end if;
  if v_card.next_term_begins is null then
    v_missing := v_missing || ', Next term begins';
  end if;
  if v_missing <> '' then
    raise exception 'Complete these report details before submitting: %', ltrim(v_missing, ', ');
  end if;

  if v_report_id is null then
    insert into public.report_cards (
      school_id, learner_id, class_id, term_id, academic_year_id,
      status, submission_count, submitted_at
    )
    values (
      target_school_id, target_learner_id, v_class_id, target_term_id, v_academic_year_id,
      'pending', 1, now()
    )
    returning id into v_report_id;
  else
    update public.report_cards
       set status = 'pending',
           submission_count = submission_count + 1,
           submitted_at = now(),
           confirmed_by = null,
           confirmed_at = null,
           sign_off_mode = null,
           signatory_name = null,
           signatory_title = null,
           signature_asset_url = null,
           headmaster_signature_url = null,
           declined_at = null,
           declined_by = null,
           declined_reason = null
     where id = v_report_id;
  end if;

  return v_report_id;
end;
$$;

revoke all on function public.submit_report_card(uuid, uuid, uuid) from public, anon;
grant execute on function public.submit_report_card(uuid, uuid, uuid) to authenticated;

-- Administrator reviews one pending report card: approve (endorsing the school's
-- signature) or decline (returning it to the class teacher with a reason).
create or replace function public.review_report_card(
  target_school_id uuid,
  target_learner_id uuid,
  target_term_id uuid,
  p_decision text,
  p_reason text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_report_id uuid;
  v_status text;
  v_school record;
  v_mode text;
  v_signature text;
  v_reason text;
begin
  if p_decision is null or p_decision not in ('approve', 'decline') then
    raise exception 'invalid review decision';
  end if;

  if not public.has_school_permission(target_school_id, 'report.read') then
    raise exception 'not permitted';
  end if;

  if not exists (
    select 1 from public.terms
     where id = target_term_id and school_id = target_school_id
  ) then
    raise exception 'term_school_fkey';
  end if;

  select id, status into v_report_id, v_status
  from public.report_cards
  where school_id = target_school_id
    and learner_id = target_learner_id
    and term_id = target_term_id
  for update;

  if v_report_id is null or v_status <> 'pending' then
    raise exception 'only pending reports can be reviewed';
  end if;

  if p_decision = 'approve' then
    select sign_off_mode, headmaster_name, headmaster_title, headmaster_signature_url
      into v_school
      from public.schools
     where id = target_school_id;

    v_mode := case
      when v_school.sign_off_mode = 'draw'
        or (v_school.sign_off_mode = 'image' and v_school.headmaster_signature_url is not null)
        then 'draw'
      else 'stamp'
    end;
    v_signature := case when v_mode = 'stamp' then null else v_school.headmaster_signature_url end;

    if v_mode <> 'stamp' and v_signature is null then
      raise exception 'Configure a headmaster signature before approving report cards.';
    end if;

    update public.report_cards
       set status = 'confirmed',
           confirmed_by = auth.uid(),
           confirmed_at = now(),
           sign_off_mode = v_mode,
           signatory_name = v_school.headmaster_name,
           signatory_title = v_school.headmaster_title,
           signature_asset_url = v_signature,
           headmaster_signature_url = v_signature,
           declined_at = null,
           declined_by = null,
           declined_reason = null
     where id = v_report_id;
  else
    v_reason := nullif(left(btrim(coalesce(p_reason, '')), 500), '');
    if v_reason is null then
      raise exception 'Give a reason when declining a report card.';
    end if;

    update public.report_cards
       set status = 'declined',
           declined_at = now(),
           declined_by = auth.uid(),
           declined_reason = v_reason,
           confirmed_by = null,
           confirmed_at = null,
           sign_off_mode = null,
           signatory_name = null,
           signatory_title = null,
           signature_asset_url = null,
           headmaster_signature_url = null
     where id = v_report_id;
  end if;

  return v_report_id;
end;
$$;

revoke all on function public.review_report_card(uuid, uuid, uuid, text, text) from public, anon;
grant execute on function public.review_report_card(uuid, uuid, uuid, text, text) to authenticated;

-- Close the old direct-write policies: report cards are now created and edited
-- only by the assigned class teacher while in draft/declined, and reviewed only
-- through review_report_card. Approved/pending cards are read-only to clients.
drop policy if exists report_cards_insert_managers on public.report_cards;
drop policy if exists report_cards_update_managers on public.report_cards;

create policy report_cards_insert_class_teacher
  on public.report_cards for insert to authenticated
  with check (
    public.is_assigned_class_teacher(school_id, class_id)
    and status = 'draft'
  );

create policy report_cards_update_class_teacher
  on public.report_cards for update to authenticated
  using (
    public.is_assigned_class_teacher(school_id, class_id)
    and status in ('draft', 'declined')
  )
  with check (
    public.is_assigned_class_teacher(school_id, class_id)
    and status in ('draft', 'declined')
  );
