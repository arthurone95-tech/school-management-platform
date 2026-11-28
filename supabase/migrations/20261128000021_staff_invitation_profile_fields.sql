-- Forward-only: staff profile / invitation fields for Ama scope.
alter table public.school_members
  add column if not exists first_name text,
  add column if not exists last_name text,
  add column if not exists gender text,
  add column if not exists qualification text,
  add column if not exists qualification_other text,
  add column if not exists phone text,
  add column if not exists residential_address text;

alter table public.staff_invitations
  add column if not exists first_name text,
  add column if not exists last_name text,
  add column if not exists gender text,
  add column if not exists qualification text,
  add column if not exists qualification_other text,
  add column if not exists phone text,
  add column if not exists residential_address text,
  add column if not exists assigned_class_id uuid references public.classes (id) on delete set null;
