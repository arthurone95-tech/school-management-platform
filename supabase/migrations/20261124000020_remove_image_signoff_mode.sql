-- Remove the cropped-image headmaster sign-off mode (owner instruction).
-- Migration: 20261124000020_remove_image_signoff_mode.sql

-- Keep already-configured signatures working by treating an existing image
-- configuration as a drawn signature; schools without a signature fall back to
-- the name/title stamp, which needs no uploaded asset.
alter table public.schools
  drop constraint if exists schools_sign_off_mode_check;

update public.schools
  set sign_off_mode = case
    when headmaster_signature_url is not null then 'draw'
    else 'stamp'
  end
  where sign_off_mode = 'image';

alter table public.schools
  alter column sign_off_mode set default 'stamp';

alter table public.schools
  add constraint schools_sign_off_mode_check
    check (sign_off_mode in ('stamp', 'draw'));

-- Confirmed report cards keep rendering an existing image through the draw
-- path; snapshots without an asset can no longer claim the removed mode.
alter table public.report_cards
  drop constraint if exists report_cards_sign_off_mode_check;

update public.report_cards
  set sign_off_mode = case
    when signature_asset_url is not null or headmaster_signature_url is not null
      then 'draw'
    else 'stamp'
  end
  where sign_off_mode = 'image';

alter table public.report_cards
  add constraint report_cards_sign_off_mode_check
    check (sign_off_mode in ('stamp', 'draw'));
