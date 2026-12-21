-- Batch 3: privacy/data-lifecycle/operations foundations.
-- 20261223000001_privacy_data_lifecycle.sql
--
-- Adds: school agreement acceptance (append-only), learner erasure markers,
-- per-school retention setting, and learner.erase / learner.export permissions.
-- All tenant-owned tables carry school_id and RLS. No personal data is written
-- to audit details. The agreement-acceptance function is SECURITY DEFINER and
-- intentionally does NOT depend on the suspended read-only guard added by Batch 2
-- (it is safe to run in read-only mode).

-- ---------------------------------------------------------------------------
-- School agreements (append-only). The school confirms acceptance of a versioned
-- agreement (terms / data_processing). A new version in code means a new row is
-- required; old rows are retained as evidence.
-- ---------------------------------------------------------------------------

create table public.school_agreements (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools (id) on delete restrict,
  agreement_key text not null check (agreement_key in ('terms', 'data_processing')),
  version text not null check (length(btrim(version)) between 1 and 40),
  accepted_by uuid not null references auth.users (id) on delete restrict,
  accepted_at timestamptz not null default now(),
  constraint school_agreements_school_id_id_key unique (school_id, id)
);

comment on table public.school_agreements is
  'Append-only record of a school accepting a versioned agreement. Personal data is limited to the accepting user id and timestamp.';

create index school_agreements_school_key_idx
  on public.school_agreements (school_id, agreement_key, accepted_at desc);

alter table public.school_agreements enable row level security;

-- School owners/administrators may read their own school's acceptance rows.
-- Read access is intentionally limited to roles that manage school policy.
-- Direct membership check (not the normal write gate): agreement acceptance and
-- its acknowledgement must remain readable in read-only/suspended mode.
create policy school_agreements_select_school_managers
  on public.school_agreements for select to authenticated
  using (
    exists (
      select 1
      from public.school_members m
      where m.school_id = school_agreements.school_id
        and m.user_id = (select auth.uid())
        and m.status = 'active'
        and m.role in ('school_owner', 'school_administrator')
    )
  );

-- No insert/update/delete policies for authenticated users: rows are written only
-- by the SECURITY DEFINER function below, which binds school/user from session.

revoke all on public.school_agreements from anon, public;
grant select on public.school_agreements to authenticated;
grant select, insert on public.school_agreements to service_role;

-- Append-only even for the server key: an acceptance row is evidence and must
-- never be edited or deleted.
create or replace function public.school_agreements_append_only()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'school_agreements is append-only';
end;
$$;

create trigger school_agreements_no_update_delete
  before update or delete on public.school_agreements
  for each row execute function public.school_agreements_append_only();

-- ---------------------------------------------------------------------------
-- Learner erasure marker. Personal fields are overwritten in-place (no row
-- deletion) so references from attendance/results/history remain intact.
-- ---------------------------------------------------------------------------

alter table public.learners
  add column if not exists erased_at timestamptz,
  add column if not exists erased_by uuid references auth.users (id) on delete set null;

comment on column public.learners.erased_at is
  'Set when a learner''s personal data has been irreversibly erased. The row remains for non-identifying record integrity.';
comment on column public.learners.erased_by is
  'User who performed the erasure (id only; no personal data).';

-- ---------------------------------------------------------------------------
-- Per-school retention setting (months). Default 60 is a placeholder and must
-- be confirmed by legal review before production use.
-- ---------------------------------------------------------------------------

create table public.school_retention_settings (
  school_id uuid primary key references public.schools (id) on delete restrict,
  retention_months integer not null default 60 check (retention_months between 1 and 600),
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users (id) on delete restrict,
  constraint school_retention_settings_school_id_id_key unique (school_id)
);

comment on table public.school_retention_settings is
  'Per-school inactive-learner personal-data retention window (months). Default is a placeholder pending legal review.';

create trigger school_retention_settings_set_updated_at
  before update on public.school_retention_settings
  for each row execute function public.set_updated_at();

alter table public.school_retention_settings enable row level security;

create policy school_retention_settings_select
  on public.school_retention_settings for select to authenticated
  using (
    public.has_school_permission(school_id, 'learner.read')
    or public.has_school_permission(school_id, 'school.manage')
    or public.has_school_permission(school_id, 'ownership.manage')
  );

create policy school_retention_settings_insert
  on public.school_retention_settings for insert to authenticated
  with check (
    public.has_school_permission(school_id, 'school.manage')
    or public.has_school_permission(school_id, 'ownership.manage')
  );

create policy school_retention_settings_update
  on public.school_retention_settings for update to authenticated
  using (
    public.has_school_permission(school_id, 'school.manage')
    or public.has_school_permission(school_id, 'ownership.manage')
  )
  with check (
    public.has_school_permission(school_id, 'school.manage')
    or public.has_school_permission(school_id, 'ownership.manage')
  );

revoke all on public.school_retention_settings from anon, public;
grant select, insert, update on public.school_retention_settings to authenticated;
grant select, insert, update on public.school_retention_settings to service_role;

-- ---------------------------------------------------------------------------
-- Permissions: personal-data erasure/export. Owner + administrator only.
-- (Never teachers.) These are also granted to platform_owner in the catalogue
-- for completeness but platform_owner must not access learner personal data
-- through the app.
-- ---------------------------------------------------------------------------

insert into public.role_permissions (role, permission) values
  ('school_owner', 'learner.erase'),
  ('school_owner', 'learner.export'),
  ('school_administrator', 'learner.erase'),
  ('school_administrator', 'learner.export')
on conflict (role, permission) do nothing;

-- ---------------------------------------------------------------------------
-- Agreement acceptance (SECURITY DEFINER). Binds the acting user and their own
-- active school membership; never trusts a school_id from the caller.
-- Works in read-only/suspended mode because it does not touch guarded tables.
-- ---------------------------------------------------------------------------

create or replace function public.accept_school_agreement(
  p_agreement_key text,
  p_version text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid;
  v_school uuid;
  v_role text;
  v_id uuid;
  v_accepted_at timestamptz;
begin
  v_user := auth.uid();
  if v_user is null then
    raise exception 'not_authenticated';
  end if;

  if p_agreement_key not in ('terms', 'data_processing') then
    raise exception 'invalid_agreement_key';
  end if;
  if p_version is null or length(btrim(p_version)) < 1 or length(btrim(p_version)) > 40 then
    raise exception 'invalid_version';
  end if;

  select m.school_id, m.role
    into v_school, v_role
  from public.school_members m
  where m.user_id = v_user and m.status = 'active'
  limit 1;

  if v_school is null then
    raise exception 'no_active_membership';
  end if;
  if v_role not in ('school_owner', 'school_administrator') then
    raise exception 'not_permitted';
  end if;

  insert into public.school_agreements (school_id, agreement_key, version, accepted_by)
  values (v_school, p_agreement_key, btrim(p_version), v_user)
  returning id, accepted_at into v_id, v_accepted_at;

  -- Audit without personal data.
  insert into public.audit_events (school_id, actor_user_id, action, target_table, target_id, details)
  values (
    v_school,
    v_user,
    'agreement.accepted',
    'school_agreements',
    v_id::text,
    jsonb_build_object('agreement_key', p_agreement_key, 'version', btrim(p_version))
  );

  return jsonb_build_object(
    'ok', true,
    'id', v_id,
    'school_id', v_school,
    'agreement_key', p_agreement_key,
    'version', btrim(p_version),
    'accepted_at', v_accepted_at
  );
end;
$$;

revoke all on function public.accept_school_agreement(text, text) from public, anon;
grant execute on function public.accept_school_agreement(text, text) to authenticated;

-- ---------------------------------------------------------------------------
-- Erase a learner's personal data (SECURITY DEFINER). Irreversible.
-- Allowed only for inactive learners in the caller's own school, and only when
-- the caller holds learner.erase. Overwrites personal fields with placeholders,
-- clears free-text report fields, removes portal credentials, and stamps
-- erased_at. Does NOT delete the learner row or academic/attendance rows.
-- The auth user removal is handled by the server route AFTER this succeeds.
-- ---------------------------------------------------------------------------

create or replace function public.erase_learner_personal_data(
  p_school_id uuid,
  p_learner_id uuid,
  p_reason text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid;
  v_learner record;
  v_username text;
  v_birth date;
begin
  v_user := auth.uid();
  if v_user is null then
    raise exception 'not_authenticated';
  end if;

  if p_reason is null or length(btrim(p_reason)) < 3 then
    raise exception 'reason_required';
  end if;

  if not public.has_school_permission(p_school_id, 'learner.erase') then
    raise exception 'not_permitted';
  end if;

  select id, school_id, status, date_of_birth, erased_at, auth_user_id, portal_access_state
    into v_learner
  from public.learners
  where id = p_learner_id and school_id = p_school_id
  for update;

  if not found then
    raise exception 'learner_not_found';
  end if;
  if v_learner.status <> 'inactive' then
    raise exception 'learner_not_inactive';
  end if;
  if v_learner.erased_at is not null then
    raise exception 'already_erased';
  end if;

  -- Username must stay unique per school, match the username format check and
  -- fit the 32-character limit after the personal name is gone.
  v_username := 'erased' || substr(md5(gen_random_uuid()::text), 1, 24);
  v_birth := make_date(extract(year from v_learner.date_of_birth)::int, 1, 1);

  update public.learners
  set
    first_name = 'Erased',
    last_name = 'Learner',
    gender = 'other',
    date_of_birth = v_birth,
    residential_address = 'Erased',
    guardian_phone = '0000000000',
    guardian_email = null,
    student_email = null,
    health_status = null,
    username = v_username,
    auth_user_id = null,
    portal_access_state = 'none',
    erased_at = now(),
    erased_by = v_user,
    updated_at = now()
  where id = p_learner_id and school_id = p_school_id;

  -- Remove one-time portal credentials (personal access material).
  delete from public.learner_portal_credentials
  where learner_id = p_learner_id and school_id = p_school_id;

  -- Clear free-text fields on report cards (may contain personal remarks).
  update public.report_cards
  set
    conduct = null,
    attitude = null,
    interest = null,
    teacher_remarks = null,
    headmaster_remark = null,
    updated_at = now()
  where learner_id = p_learner_id and school_id = p_school_id;

  -- Audit without personal data.
  insert into public.audit_events (school_id, actor_user_id, action, target_table, target_id, details)
  values (
    p_school_id,
    v_user,
    'learner.personal_data_erased',
    'learners',
    p_learner_id::text,
    jsonb_build_object('reason_recorded', true)
  );

  return jsonb_build_object(
    'ok', true,
    'learner_id', p_learner_id,
    'erased_at', now(),
    'auth_user_id', v_learner.auth_user_id
  );
end;
$$;

revoke all on function public.erase_learner_personal_data(uuid, uuid, text) from public, anon;
grant execute on function public.erase_learner_personal_data(uuid, uuid, text) to authenticated;
