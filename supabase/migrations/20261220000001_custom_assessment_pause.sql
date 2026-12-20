-- Pause custom assessment behind a per-school, service-role-only switch.
--
-- Custom grading remains in the code and in existing records. New schools get
-- the GES standard and cannot opt into custom grading. Only a trusted server
-- using the service role (with no signed-in user) can grant the exception for
-- one school; a signed-in administrator cannot set the flag or choose custom
-- mode, even when they call the database directly.
alter table public.schools
  add column if not exists custom_assessment_allowed boolean not null default false;

comment on column public.schools.custom_assessment_allowed is
  'True only when the platform owner has explicitly allowed this school to use the paused custom assessment framework. Writes are restricted to the service role by trigger.';

-- Preserve every school that already uses custom assessment: the new switch is
-- enabled for those schools only, before the guard trigger is installed.
update public.schools
set custom_assessment_allowed = true
where assessment_mode = 'custom';

create or replace function public.enforce_custom_assessment_pause()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- A signed-in caller (including the service role carrying a user JWT) may
  -- never change the pause switch. Trusted server writes carry no JWT subject.
  if auth.uid() is not null
     and new.custom_assessment_allowed is distinct from old.custom_assessment_allowed then
    raise exception 'Custom assessment permission can only be changed by the platform owner.'
      using errcode = '42501';
  end if;

  -- Apply to every caller, service role included: only a school explicitly
  -- allowed by the platform owner may store the custom assessment mode.
  if new.assessment_mode = 'custom'
     and coalesce(new.custom_assessment_allowed, false) = false then
    raise exception 'Custom assessment is paused for this school. Contact the platform owner.'
      using errcode = '23514';
  end if;

  return new;
end;
$$;

drop trigger if exists enforce_custom_assessment_pause on public.schools;
create trigger enforce_custom_assessment_pause
  before insert or update on public.schools
  for each row execute function public.enforce_custom_assessment_pause();

revoke all on function public.enforce_custom_assessment_pause() from public, anon, authenticated, service_role;
grant execute on function public.enforce_custom_assessment_pause() to public;
