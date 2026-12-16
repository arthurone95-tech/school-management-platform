-- Technical issue reports submitted by school administrators.
--
-- A report is school-scoped like every other record. The API route derives the
-- school and the submitting user from the verified session; this table and its
-- policies are the boundary that holds even if application code is bypassed.
-- Only callers who hold `school.manage` for the owning school can read or
-- triage a report. The free-text description may contain operational detail,
-- so it is deliberately not copied into the audit trail.

create table if not exists public.support_reports (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools (id) on delete restrict,
  created_by uuid not null references auth.users (id) on delete restrict,
  issue text not null check (length(btrim(issue)) between 10 and 5000),
  affected_page text not null
    check (length(btrim(affected_page)) between 1 and 200),
  browser text check (
    browser is null or length(btrim(browser)) between 1 and 80
  ),
  status text not null default 'open'
    check (status in ('open', 'in_progress', 'resolved')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint support_reports_id_school_key unique (id, school_id)
);

comment on table public.support_reports is
  'Technical issue reports submitted by school administrators. Read and write access is limited to callers holding school.manage for the owning school.';

create index if not exists support_reports_school_created_idx
  on public.support_reports (school_id, created_at desc);

-- ---------------------------------------------------------------------------
-- Row Level Security
-- ---------------------------------------------------------------------------

alter table public.support_reports enable row level security;

-- Administrators see every report for their own school only.
create policy support_reports_select_managers
  on public.support_reports for select to authenticated
  using (public.has_school_permission(school_id, 'school.manage'));

-- A report is always attributed to the verified caller. A caller cannot write a
-- report into another school or on another administrator's behalf.
create policy support_reports_insert_managers
  on public.support_reports for insert to authenticated
  with check (
    public.has_school_permission(school_id, 'school.manage')
    and created_by = (select auth.uid())
  );

-- Triage (for example moving a report from open to resolved) stays with the
-- school's administrators. There is no delete policy: a report is a record.
create policy support_reports_update_managers
  on public.support_reports for update to authenticated
  using (public.has_school_permission(school_id, 'school.manage'))
  with check (public.has_school_permission(school_id, 'school.manage'));

create trigger support_reports_set_updated_at
  before update on public.support_reports
  for each row execute function public.set_updated_at();

revoke all on public.support_reports from anon;
revoke all on public.support_reports from public;
grant select, insert, update on public.support_reports to authenticated;
grant select, insert, update on public.support_reports to service_role;
