# Batch 3 handoff / needs

Cross-batch items found while implementing Batch 3 on `batch-3-privacy-ops`.

## Sidebar links (Batch 1-owned)
- `src/components/sidebar.tsx` is Batch 1-owned, so this batch did not add links
  to the new public `/terms` or `/contact` pages. The dashboard in-app privacy
  page (`/dashboard/privacy`) stays linked and now points to both public pages.

## Dirty worktree contains other batches' work
- The worktree already contained modified/untracked files outside Batch 3
  ownership (owner console, password/rate-limit/auth changes, licensing,
  migrations `20261221000001`, `20261221000002`, `20261222000001`,
  `20261222000002`). They were not reverted or committed by Batch 3.
- A Batch 3 commit should stage only Batch 3-owned files.

## Verification blockers (not Batch 3 files)
- `npm run lint` has one remaining error in `src/app/owner/owner-client.tsx`
  (`react-hooks/set-state-in-effect`, line 38). That file belongs to the owner
  console batch; Batch 3 did not edit it.
- Several uncommitted migrations from other batches were saved with a UTF-8 BOM
  (`20261221000001_rate_limit.sql`, `20261221000002_private_storage.sql`,
  `20261222000001_school_licensing.sql`, `20261222000002_school_write_gate.sql`).
  PostgreSQL rejects a BOM at the start of a statement, so they must be re-saved
  without it before they can be applied or tested.
- `20261221000002_private_storage.sql` is not guarded like
  `20261124000019_headmaster_signoff_modes.sql`: it references
  `storage.buckets`/`storage.objects` and `public.schools.signature_url`
  unconditionally. No migration in this worktree adds `schools.signature_url`,
  so the stack fails on a fresh database until that is resolved by its owner.

## Test harness changes made by Batch 3 (shared, backward compatible)
- `tests/database/harness.ts` now strips a UTF-8 BOM from migration files,
  provides a minimal `storage` schema stub, and accepts an optional
  `skip: [filename]` list. Batch 3's DB test skips the unrelated
  `20261221000002_private_storage.sql`. Existing tests are unaffected.

## Legal/product confirmation
- Public privacy/terms text and the in-app agreement wording need lawyer review
  before real-school use (see `docs/LEGAL_REVIEW_NEEDED.md`).
- The 60-month retention default is a placeholder.
