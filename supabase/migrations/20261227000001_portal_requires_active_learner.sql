-- A learner's portal access requires both an active portal account and an
-- active learner status. Deactivating a learner (left/withdrawn) therefore ends
-- portal access without destroying the portal account; reactivating restores it.
--
-- The app routes check the same pair, but this SECURITY DEFINER resolver is the
-- database boundary used by the portal report, event and timetable functions.

create or replace function public.portal_resolve_learner()
returns table (learner_id uuid, school_id uuid, class_id uuid)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  return query
  select l.id, l.school_id, p.class_id
  from public.learners l
  left join public.learner_class_placements p
    on p.learner_id = l.id and p.ended_at is null
  where l.auth_user_id = auth.uid()
    and l.portal_access_state = 'active'
    and l.status = 'active'
  limit 1;
end;
$$;

revoke all on function public.portal_resolve_learner() from public, anon;
grant execute on function public.portal_resolve_learner() to authenticated;
