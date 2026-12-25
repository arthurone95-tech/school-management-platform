-- Promotion decision rework: allow the "pending" decision and remove the
-- retired "graduate" option from the report_cards promotion_decision check.
--
-- Stored values (report_cards.promotion_decision):
--   null     (No Decision)  no promotion decision recorded
--   promote  (Promote)      the student moves to the next class
--   repeat   (Repeat)       the student stays in the current class
--   pending  (Pending)      the student stays in the current class; the
--                            report card shows "-" in "Promoted to"

alter table public.report_cards
  drop constraint if exists report_cards_promotion_decision_check;

-- Retire the removed "graduate" value on existing rows. "pending" keeps the
-- learner in the current class and renders "-" in "Promoted to", matching the
-- approved replacement semantics without discarding the recorded decision.
update public.report_cards
  set promotion_decision = 'pending'
  where promotion_decision = 'graduate';

alter table public.report_cards
  add constraint report_cards_promotion_decision_check
    check (promotion_decision is null or promotion_decision in ('promote','repeat','pending'));
