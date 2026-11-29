-- Add optional profile image URL for staff members.
alter table public.school_members
  add column if not exists profile_image_url text;

comment on column public.school_members.profile_image_url is
  'Optional public URL of the staff member profile image, stored in school-assets storage.';