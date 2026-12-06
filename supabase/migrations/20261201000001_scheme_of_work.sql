-- Scheme of Work: teacher's selected strands/sub-strands per term.
--
-- Every saved scheme row is scoped by school_id + teacher_id + term + class +
-- subject, so a teacher in School A can never see another teacher's or another
-- school's scheme records. Content standards / indicators / exemplars are
-- intentionally NOT stored: the UI works only with strand / sub-strand
-- hierarchy loaded from docs/by-class/.
--
-- A teacher's scheme is private to that teacher (teacher_id = auth.uid()) but
-- is not tied to the teacher's class or subject assignments.

create table public.scheme_strands (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools (id) on delete restrict,
  teacher_id uuid not null references auth.users (id) on delete restrict,
  academic_year_id uuid not null,
  term_id uuid not null,
  class_id uuid not null,
  subject_id uuid,
  subject_name text not null check (length(btrim(subject_name)) between 1 and 120),
  strand_number integer not null check (strand_number > 0),
  strand_name text not null check (length(btrim(strand_name)) between 1 and 120),
  sub_strand_number integer not null check (sub_strand_number > 0),
  sub_strand_name text not null check (length(btrim(sub_strand_name)) between 1 and 120),
  week_range text check (length(btrim(week_range)) between 1 and 40),
  note text check (length(btrim(note)) between 1 and 500),
  completed boolean not null default false,
  completed_at timestamptz,
  carried_over boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint scheme_strands_id_school_key unique (id, school_id),
  constraint scheme_strands_id_teacher_key unique (id, teacher_id),
  constraint scheme_strands_class_school_fkey
    foreign key (class_id, school_id)
    references public.classes (id, school_id) on delete restrict,
  constraint scheme_strands_subject_school_fkey
    foreign key (subject_id, school_id)
    references public.subjects (id, school_id) on delete restrict,
  constraint scheme_strands_year_school_fkey
    foreign key (academic_year_id, school_id)
    references public.academic_years (id, school_id) on delete restrict,
  constraint scheme_strands_term_school_fkey
    foreign key (term_id, school_id)
    references public.terms (id, school_id) on delete restrict
);

-- One row per topic per teacher, class, subject and term: a double click or a
-- repeated carry-over can never create duplicates.
create unique index scheme_strands_topic_key
  on public.scheme_strands (
    school_id, teacher_id, term_id, class_id, subject_name,
    strand_number, sub_strand_number
  );

alter table public.scheme_strands enable row level security;

create policy scheme_strands_select_teacher
  on public.scheme_strands for select to authenticated
  using (
    public.has_school_permission(school_id, 'scheme.read')
    and teacher_id = auth.uid()
  );

create policy scheme_strands_insert_teacher
  on public.scheme_strands for insert to authenticated
  with check (
    public.has_school_permission(school_id, 'scheme.manage')
    and teacher_id = auth.uid()
  );

create policy scheme_strands_update_teacher
  on public.scheme_strands for update to authenticated
  using (
    public.has_school_permission(school_id, 'scheme.manage')
    and teacher_id = auth.uid()
  )
  with check (
    public.has_school_permission(school_id, 'scheme.manage')
    and teacher_id = auth.uid()
  );

create policy scheme_strands_delete_teacher
  on public.scheme_strands for delete to authenticated
  using (
    public.has_school_permission(school_id, 'scheme.manage')
    and teacher_id = auth.uid()
  );

create trigger scheme_strands_set_updated_at
  before update on public.scheme_strands
  for each row execute function public.set_updated_at();

create trigger scheme_strands_audit
  after insert or update or delete on public.scheme_strands
  for each row execute function public.audit_row_change();

revoke all on public.scheme_strands from anon;
grant select, insert, update, delete on public.scheme_strands to authenticated;
grant select, insert, update, delete on public.scheme_strands to service_role;

-- -----------------------------------------------------------
-- Expose ges_level on accessible_classes so the Scheme of Work page can map
-- a class to its curriculum level (docs/by-class/).
-- -----------------------------------------------------------

drop function if exists public.accessible_classes(uuid);
create function public.accessible_classes(target_school_id uuid)
returns table (
  class_id uuid,
  class_name text,
  is_active boolean,
  ges_level text
)
language sql
stable
security definer
set search_path = ''
as $$
  select c.id, c.name, c.is_active, c.ges_level
  from public.classes c
  where c.school_id = target_school_id
    and public.can_access_class(target_school_id, c.id)
  order by c.name;
$$;

comment on function public.accessible_classes(uuid) is
  'Classes the caller may take attendance for, with ges_level for curriculum mapping. Fail closed.';

revoke all on function public.accessible_classes(uuid) from public;
revoke all on function public.accessible_classes(uuid) from anon;
grant execute on function public.accessible_classes(uuid) to authenticated;

-- -----------------------------------------------------------
-- Scheme of Work is open to every teacher for every class: a teacher may be
-- asked to cover another class or subject for a while, and should not need an
-- administrator to change their assignments first. Teachers cannot read the
-- classes table directly, so this gated helper lists the school's active
-- classes for anyone holding scheme.read. Only classes of the caller's own
-- school are ever returned.
-- -----------------------------------------------------------

create function public.scheme_classes(target_school_id uuid)
returns table (
  class_id uuid,
  class_name text,
  ges_level text
)
language sql
stable
security definer
set search_path = ''
as $$
  select c.id, c.name, c.ges_level
  from public.classes c
  where c.school_id = target_school_id
    and c.is_active
    and public.has_school_permission(target_school_id, 'scheme.read')
  order by c.sort_order nulls last, c.name;
$$;

revoke all on function public.scheme_classes(uuid) from public, anon;
grant execute on function public.scheme_classes(uuid) to authenticated;

-- -----------------------------------------------------------
-- Permissions: scheme.read / scheme.manage for staff roles
-- -----------------------------------------------------------

insert into public.role_permissions (role, permission) values
  ('school_owner', 'scheme.read'),
  ('school_owner', 'scheme.manage'),
  ('school_administrator', 'scheme.read'),
  ('school_administrator', 'scheme.manage'),
  ('teacher', 'scheme.read'),
  ('teacher', 'scheme.manage')
on conflict (role, permission) do nothing;
