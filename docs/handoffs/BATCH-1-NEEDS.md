# Batch 1 (security) - changes other batches need

The `school-assets` storage bucket is now **private**. Files are read through
short-lived signed URLs generated on the server (10 minutes for notice
attachments, 1 hour for a report-card signature or staff avatar). Older public
URLs are reduced back to their object path before signing, so existing rows keep
working.

The Batch 1 server side is done. Two screens owned by other batches still write
permanent public URLs from the browser, which will no longer resolve once the
bucket is private:

1. `src/app/dashboard/school/headmaster-signoff-settings.tsx` (Batch 3 owns
   `src/app/dashboard/school/**`)
   - `POST /api/staff/school/signature` now returns `{ ok, path, url }` where
     `path` is the object path to store and `url` is a 1-hour signed preview URL.
   - Please persist `path` (not `url`) into `headmasterSignatureUrl`, and display
     a signed URL for the preview (the stored path can be signed server-side, or
     use the returned `url` for the immediate preview only).
   - `src/lib/security/private-storage.ts` (`signedAssetUrl`, `storedAssetPath`)
     is the shared helper, if useful.

2. `src/app/dashboard/school/school-client.tsx` (Batch 3) and
   `src/app/dashboard/account/account-client.tsx`
   - Both upload logo / avatar images directly with the browser client and then
     call `getPublicUrl(...)`. The object path should be stored instead, and a
     signed URL used for display.

Nothing in this note blocks Batch 1: the server already re-signs stored values
whether they are paths or old URLs, so a stored signed URL still renders (it is
just re-signed on each read).
