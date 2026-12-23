-- Stream-aware, idempotent end-of-year promotions.
--
-- Adds the class a learner was moved to when a promotion was applied, so a
-- second run can never move anyone twice, and seeds the promotion.apply
-- permission for school owners and administrators only.

alter table public.report_cards
  add column if not exists promotion_applied_class_id uuid;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'report_cards_promotion_class_school_fkey'
  ) then
    alter table public.report_cards
      add constraint report_cards_promotion_class_school_fkey
      foreign key (promotion_applied_class_id, school_id)
      references public.classes (id, school_id) on delete restrict;
  end if;
end $$;

comment on column public.report_cards.promotion_applied_at is
  'Set once the promotion decision on this report card has been applied. A second run skips it.';
comment on column public.report_cards.promotion_applied_class_id is
  'The class the learner was moved to (repeat: the class they stayed in; graduate: null).';

insert into public.role_permissions (role, permission) values
  ('school_owner', 'promotion.apply'),
  ('school_administrator', 'promotion.apply')
on conflict (role, permission) do nothing;
