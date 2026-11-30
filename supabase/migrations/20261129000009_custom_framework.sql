-- Phase 8: custom framework data model.
alter table public.assessment_components
  add column if not exists max_score numeric(7,2) not null default 100
    check (max_score > 0),
  add column if not exists sort_order integer not null default 0;

alter table public.assessments
  add column if not exists component_id uuid;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'assessments_component_school_fkey'
  ) then
    alter table public.assessments
      add constraint assessments_component_school_fkey
      foreign key (component_id, school_id)
      references public.assessment_components (id, school_id) on delete restrict;
  end if;
end $$;

create unique index if not exists assessments_custom_sheet_key
  on public.assessments (school_id, class_id, subject_id, term_id, component_id)
  where component_id is not null;

create table if not exists public.class_subjects (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools (id) on delete restrict,
  class_id uuid not null,
  subject_id uuid not null,
  is_compulsory boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint class_subjects_class_school_fkey
    foreign key (class_id, school_id) references public.classes (id, school_id) on delete restrict,
  constraint class_subjects_subject_school_fkey
    foreign key (subject_id, school_id) references public.subjects (id, school_id) on delete restrict,
  constraint class_subjects_id_school_key unique (id, school_id),
  constraint class_subjects_class_subject_key unique (class_id, subject_id)
);

alter table public.class_subjects enable row level security;
create policy class_subjects_select_permitted
  on public.class_subjects for select to authenticated
  using (public.has_school_permission(school_id, 'academic.read') or public.has_school_permission(school_id, 'assessment.read'));
create policy class_subjects_insert_managers
  on public.class_subjects for insert to authenticated
  with check (public.has_school_permission(school_id, 'academic.manage'));
create policy class_subjects_update_managers
  on public.class_subjects for update to authenticated
  using (public.has_school_permission(school_id, 'academic.manage'))
  with check (public.has_school_permission(school_id, 'academic.manage'));
create policy class_subjects_delete_managers
  on public.class_subjects for delete to authenticated
  using (public.has_school_permission(school_id, 'academic.manage'));

create table if not exists public.school_report_settings (
  school_id uuid primary key references public.schools (id) on delete restrict,
  show_class_position boolean not null default true,
  show_subject_positions boolean not null default true,
  show_remarks boolean not null default true,
  show_attendance boolean not null default true,
  show_fees boolean not null default true,
  show_teacher_phone boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.school_report_settings enable row level security;
create policy school_report_settings_select_permitted
  on public.school_report_settings for select to authenticated
  using (public.has_school_permission(school_id, 'school.manage') or public.has_school_permission(school_id, 'assessment.read'));
create policy school_report_settings_upsert_managers
  on public.school_report_settings for insert to authenticated
  with check (public.has_school_permission(school_id, 'school.manage'));
create policy school_report_settings_update_managers
  on public.school_report_settings for update to authenticated
  using (public.has_school_permission(school_id, 'school.manage'))
  with check (public.has_school_permission(school_id, 'school.manage'));

create table if not exists public.framework_versions (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools (id) on delete restrict,
  version integer not null,
  status text not null check (status in ('draft','active','retired')),
  config jsonb not null default '{}'::jsonb,
  activated_at timestamptz,
  activated_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint framework_versions_school_version_key unique (school_id, version),
  constraint framework_versions_id_school_key unique (id, school_id)
);
create unique index if not exists framework_versions_one_active
  on public.framework_versions (school_id)
  where status = 'active';
alter table public.framework_versions enable row level security;
create policy framework_versions_select_permitted
  on public.framework_versions for select to authenticated
  using (public.has_school_permission(school_id, 'academic.manage') or public.has_school_permission(school_id, 'assessment.read'));
create policy framework_versions_insert_managers
  on public.framework_versions for insert to authenticated
  with check (public.has_school_permission(school_id, 'academic.manage'));
create policy framework_versions_update_managers
  on public.framework_versions for update to authenticated
  using (public.has_school_permission(school_id, 'academic.manage'))
  with check (public.has_school_permission(school_id, 'academic.manage'));