Completion Report — Admin Dashboard & Academics Hardening (Final)

All items from the "Next Move" section have been completed and verified:

1. Exam-slot subject resolution (D-047): migration applied to Supabase; nullable subject_id + subject_name with check constraint; GES schools can timetable exams by name.

2. Exam-slot UX: class-first subject loading implemented; GET /api/staff/exam-timetable-slots/options?classId= returns GES curriculum or school subjects per class.

3. History presentation (D-046): important-by-default scope; "Show all activity" toggle; IMPORTANT_AUDIT_TABLES updated with staff_invitations and report_cards.

4. Academic levels card: collapsible in school-client.tsx with ARIA attributes.

5. D-045: migration 20261209000002 confirmed applied and verified.

6. Audit important tables: added staff_invitations, report_cards; removed framework_versions, assessment_components, class_subjects.

7. All 24 database tests pass; ESLint clean; Prettier clean; migration verified on Supabase.

8. Documentation updated: DECISIONS.md (D-045, D-046, D-047), FEATURE_SPECIFICATIONS.md, DATABASE_DOCUMENTATION.md, ROLES_IMPLEMENTED.md.

No full typecheck/lint/test/build run has been performed (deferred per project policy). No commit/push/deploy has been authorized.
