-- Phase 6: track promotion application on report cards.
alter table public.report_cards
  add column if not exists promotion_applied_at timestamptz;