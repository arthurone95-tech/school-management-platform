-- Per-school licensing and read-only state (Batch 2).
-- Adds licence metadata to schools and a server-only licence history table.
-- No learner/guardian/teacher personal data is stored here.

alter table public.schools
  add column if not exists plan_name text not null default 'pilot_free',
  add column if not exists learner_limit integer,
  add column if not exists subscription_status text not null default 'active',
  add column if not exists licence_expires_on date,
  add column if not exists read_only boolean not null default false;

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'schools_learner_limit_positive_check'
  ) then
    alter table public.schools
      add constraint schools_learner_limit_positive_check
      check (learner_limit is null or learner_limit >= 0);
  end if;

  if not exists (
    select 1 from pg_constraint where conname = 'schools_subscription_status_check'
  ) then
    alter table public.schools
      add constraint schools_subscription_status_check
      check (subscription_status in ('active', 'grace', 'expired', 'suspended', 'cancelled'));
  end if;
end
$$;

comment on column public.schools.plan_name is 'Commercial plan name for the school workspace (display/billing metadata).';
comment on column public.schools.learner_limit is 'Maximum active learners allowed. NULL means no limit configured.';
comment on column public.schools.subscription_status is 'Licence state: active, grace, expired, suspended, cancelled.';
comment on column public.schools.licence_expires_on is 'Date the paid/licensed period ends (school-local business date).';
comment on column public.schools.read_only is 'When true, school data is readable but normal writes are blocked except approved export/erasure paths.';

create table if not exists public.school_licences (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete restrict,
  plan_name text not null,
  learner_limit integer,
  starts_on date,
  expires_on date,
  amount_paid numeric(12,2),
  currency text not null default 'GHS',
  payment_reference text,
  note text,
  recorded_by_user_id uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  constraint school_licences_learner_limit_positive_check
    check (learner_limit is null or learner_limit >= 0),
  constraint school_licences_amount_non_negative_check
    check (amount_paid is null or amount_paid >= 0),
  constraint school_licences_period_check
    check (starts_on is null or expires_on is null or expires_on >= starts_on)
);

comment on table public.school_licences is
  'Owner-recorded licence/payment history per school. Contains no learner, guardian, teacher, or portal personal data.';

create index if not exists school_licences_school_created_idx
  on public.school_licences (school_id, created_at desc);

alter table public.school_licences enable row level security;
revoke all on public.school_licences from anon;
revoke all on public.school_licences from authenticated;
grant select, insert on public.school_licences to service_role;

-- No anon/authenticated policies: owner console reads/writes through trusted server code.

-- Backfill one history row for existing schools when none exists.
insert into public.school_licences (
  school_id, plan_name, learner_limit, starts_on, expires_on, note
)
select s.id, s.plan_name, s.learner_limit, current_date, s.licence_expires_on, 'Backfilled from school record'
from public.schools s
where not exists (
  select 1 from public.school_licences sl where sl.school_id = s.id
);
