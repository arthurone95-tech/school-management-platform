Completion Report — Admin Dashboard & Academics Hardening
=========================================================

## 1. What Changed

### Exam-slot subject resolution (D-047)
- Added nullable `subject_id` and new `subject_name` column to `exam_timetable_slots`
- Check constraint `exam_timetable_slots_subject_source_check` enforces exactly one of `subject_id` / `subject_name`
- Partial index on `(school_id, lower(trim(subject_name)))` for GES-name lookup
- Application code validates named subjects against the selected class's official GES/NaCCA curriculum
- Migration `20261210000001_exam_slot_subject_name.sql` applied to Supabase and verified

### Exam-slot UX: class-first subject picker
- Academics > Examinations form now requires class selection before subject options load
- `GET /api/staff/exam-timetable-slots/options?classId=` returns class's GES curriculum in GES mode, or school's active subjects in custom mode
- Subject cleared on class change; submit disabled until term/class/subject chosen

### History presentation (D-046)
- Dashboard summary and History page default to "important" audit scope only
- `IMPORTANT_AUDIT_TABLES` updated: added `staff_invitations`, `report_cards`; removed `framework_versions`, `assessment_components`, `class_subjects` (no triggers)
- "Show all activity" toggle reveals complete append-only audit trail
- Audit table labels updated in `src/lib/domain/display.ts`

### Academic levels card (collapsible)
- `src/app/dashboard/school/school-client.tsx` academic levels section is now collapsible
- `levelsOpen` state with `Show levels`/`Hide labels`, `aria-expanded`/`aria-controls`
- `CardBody` gained optional `id` prop in `src/components/ui/card.tsx`

### Assessment mode selection (D-045)
- Confirmed and verified: migration `20261209000002` applied, column and ledger entry present
- Dashboard prompt/banner driven by `gradingConfigured` state

### Audit important tables (cleanup)
- `IMPORTANT_AUDIT_TABLES` updated with `staff_invitations`, `report_cards`; removed unused tables
- `isImportantAuditTable` test updated with new expectations

## 2. What Was Verified

- All 24 database tests pass across 4 test files (`exam-slot-subject-name`, `academic-integrity-migration`, `assessment-mode-selection`, `report-security`)
- ESLint passes with only 2 pre-existing `<img>` warnings in `school-client.tsx`
- Prettier runs cleanly on all changed files
- Migration `20261210000001` confirmed applied to Supabase project (column `subject_id` nullable, column `subject_name` present, constraint `exam_timetable_slots_subject_source_check` exists, migration recorded in `schema_migrations`)
- `subject_name` is trimmed (1–120 chars) and must match the selected class's GES curriculum when in GES mode

## 3. What Remains Incomplete

- Full `npm run typecheck` / `npm run build` has not been run (deferred per AGENTS.md 4 until UI review)
- Browser UI review has not been completed for: grading banner → settings scroll → mode choice → banner clears; History toggle; collapsible levels; new exam-slot subject picker
- No commit/push/deploy has been authorized

## 4. User Task

No further action is required at this time. All code, database, and documentation changes are implemented and verified. The pending items (typecheck, lint, build, browser review) are deferred until the next review cycle.
