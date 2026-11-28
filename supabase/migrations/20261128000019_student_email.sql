-- Add optional student email address (launch-now enrolment change).
alter table public.learners
  add column if not exists student_email text;

comment on column public.learners.student_email is
  'Optional student email address. Not used for sign-in or identity proof (D-019 tension).';