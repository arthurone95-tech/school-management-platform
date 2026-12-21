# Documentation Index

## Current and authoritative

- `AGENTS.md`
- `AGENT_WORKFLOW.md`
- `AUTOMATION_WORKFLOW.md`
- `AGENT_CAPABILITIES.md`
- `docs/PRD.md`
- `docs/FEATURE_SPECIFICATIONS.md`
- `docs/SECURITY_AND_PRIVACY.md`
- `docs/DECISIONS.md`
- `docs/DATABASE_DOCUMENTATION.md`
- `docs/API_DOCUMENTATION.md`
- `docs/SYSTEM_ARCHITECTURE.md`
- `docs/UI_UX_DOCUMENTATION.md`
- `docs/DEPLOYMENT_AND_OPERATIONS.md`
- `docs/GO_LIVE_CHECKLIST.md`
- `docs/PRODUCTION_MIGRATION_RUNBOOK.md`
- `docs/OFFLINE_FIRST_DESIGN.md`
- `docs/LEGAL_REVIEW_NEEDED.md`
- `docs/ROLES_IMPLEMENTED.md`
- `docs/ENROLMENT_PERMISSION_MODEL.md`

## Historical

- `docs/archive/AGENT_NOW.md`
- `docs/archive/RESULTS_REPORTCARD_SPEC_FOR_AGENT.md`
- `docs/archive/SCHOOL_MANAGEMENT_AUDIT.md`
- `docs/archive/AUTONOMOUS_SESSION_REPORT.md`
- `docs/archive/MULTI_AGENT_EXECUTION_LOG.md`
- `docs/archive/School Owner vs. School Administrator.md`
- `docs/AUTH_ROLES_SECURITY_AUDIT.md`
- `docs/PRODUCTION_READINESS.md`
- `docs/ROADMAP_AND_TESTING.md`
- `docs/ASSESSMENT_FRAMEWORK_SPEC.md`

## Current direction (2026-12-20)

The pilot starts with one school at first. Schools will be created only by the platform owner: public sign-up and the secret-key school routes are being removed in favour of a platform-owner console. Schools are licensed per learner per term. Custom grading is paused and GES is the pilot standard; existing custom schools are preserved behind a service-role-only per-school flag. Personal data erasure and export are being added, together with password, rate-limit, private-file and security-header hardening.

These are being built in three parallel batches; until they are merged, the documents SECURITY_AND_PRIVACY, API_DOCUMENTATION, DATABASE_DOCUMENTATION, GO_LIVE_CHECKLIST and DEPLOYMENT_AND_OPERATIONS may not yet match the code.
