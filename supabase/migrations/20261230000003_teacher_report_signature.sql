-- Migration: 20261230000003_teacher_report_signature
--
-- Adds teacher signatures for report cards.
--
-- 1. school_members.signature_url stores the teacher's saved signature
--    (object path in the private school-assets bucket). Null until the
--    teacher saves one from their Account page.
-- 2. report_cards.teacher_signature_url snapshots the teacher's signature at
--    submission time, mirroring how signature_asset_url snapshots the
--    headmaster signature at approval time. A later signature change by the
--    teacher does not rewrite an already submitted card.
-- 3. submit_report_card copies the caller's current signature into
--    teacher_signature_url on each submission (may be null: the administrator
--    declines a card with no signature on review).
-- 4. review_report_card on decline clears teacher_signature_url so a
--    resubmission re-snapshots the teacher's current signature.
--
-- No new storage policy is added: the teacher signature is uploaded through a
-- route that verifies the session and writes with the admin client to a path
-- derived from the caller's own school and membership id.

alter table public.school_members
  add column if not exists signature_url text;

comment on column public.school_members.signature_url is
  'Object path in the private school-assets bucket for the teacher''s saved report card signature. Null until the teacher saves one.';

alter table public.report_cards
  add column if not exists teacher_signature_url text;

comment on column public.report_cards.teacher_signature_url is
  'Snapshot of the submitting teacher''s signature at submission time. Cleared on decline so a resubmission re-snapshots.';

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
  v_teacher_signature text;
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

  -- Snapshot the submitting teacher's current signature. May be null if the
  -- teacher has not saved one yet; the administrator decides at review.
  select sm.signature_url into v_teacher_signature
  from public.school_members sm
  join public.staff_assignments a
    on a.membership_id = sm.id and a.school_id = sm.school_id
  where sm.school_id = target_school_id
    and sm.user_id = (select auth.uid())
    and sm.status = 'active'
    and a.class_id = v_class_id
    and a.subject_id is null
    and a.subject_name is null
  limit 1;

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
      status, submission_count, submitted_at, teacher_signature_url
    )
    values (
      target_school_id, target_learner_id, v_class_id, target_term_id, v_academic_year_id,
      'pending', 1, now(), v_teacher_signature
    )
    returning id into v_report_id;
  else
    update public.report_cards
       set status = 'pending',
           submission_count = submission_count + 1,
           submitted_at = now(),
           teacher_signature_url = v_teacher_signature,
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

-- On decline, clear the teacher signature snapshot so a resubmission
-- re-snapshots the teacher's current signature.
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
           teacher_signature_url = null,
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

revoke all on function public.submit_report_card(uuid, uuid, uuid) from public, anon;
grant execute on function public.submit_report_card(uuid, uuid, uuid) to authenticated;

revoke all on function public.review_report_card(uuid, uuid, uuid, text, text) from public, anon;
grant execute on function public.review_report_card(uuid, uuid, uuid, text, text) to authenticated;