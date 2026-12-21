# Security and Privacy

**Project:** School Management Platform\
**Document status:** Initial functional requirements\
**Version:** 1.1

## 1. Purpose

This document establishes security and privacy requirements for the school management platform.

The platform may process personal information about children, parents or guardians, teachers, school administrators, and other staff. Security and privacy must therefore shape the data model, authorization design, user interface, deployment, and operational procedures from the beginning.

These requirements are engineering guidance, not legal advice. Before production use, confirm the applicable Ghanaian legal and regulatory obligations with qualified advice.

## 2. Security Objectives

The platform must protect:

- **Confidentiality:** users can access only information they are authorized to see.
- **Integrity:** unauthorized users cannot alter, fabricate, or improperly delete school records.
- **Availability:** the system can recover from reasonable failures and disruptions.
- **Accountability:** sensitive administrative actions can be investigated.
- **Privacy:** personal data is collected, used, retained, and disclosed only for defined and authorized purposes.

Tenant isolation is a core security requirement, not a later enhancement.

## 3. Threat Model

The implementation must consider at least these threats:

1. A user from one school accesses another school's records.
2. A school user gains privileges beyond their assigned responsibilities.
3. A user manipulates a school ID, learner ID, class ID, or record ID in a request.
4. An attacker exploits a vulnerable authentication or account-recovery flow.
5. A database policy permits unauthorized reads or writes.
6. A service-role secret is exposed through client code, logs, or a repository.
7. A malicious or compromised user uploads an unsafe file.
8. A forged or replayed payment callback creates false financial records.
9. A cross-site scripting or injection vulnerability exposes data or permits unauthorized actions.
10. A stolen device exposes cached or downloaded school information.
11. An administrative mistake deletes or corrupts important records.
12. A backup, export, log, or monitoring service exposes personal data.
13. A third-party dependency or integration introduces a vulnerability.
14. A network interruption causes duplicate submissions or inconsistent records.
15. A compromised administrator account is used to access or modify sensitive data.

Document additional threats discovered during implementation and testing.

## 4. Data Minimization and Classification

Collect only the personal information necessary for approved features.

Do not add sensitive fields merely because they may be useful someday. Every additional field increases the privacy, security, retention, and breach-response burden.

Classify data according to sensitivity. At a minimum, distinguish:

- Public information.
- Internal operational information.
- Personal information.
- Sensitive or highly restricted information, including records that could create significant harm if disclosed.

Learner records, contact details, assessment results, attendance histories, and family information must not be treated as public data.

Avoid collecting medical, disability, biometric, financial, or other particularly sensitive information unless a defined feature and valid basis require it and appropriate safeguards have been approved.

**Applied to the enrolment slice (D-027, D-028).** The school's paged student list returns identifiers and the current class only (`GET /api/staff/learners`); a child's residential address and guardian contact details are read **one learner at a time**, for the correction form, behind the same `learner.read` permission (`POST /api/staff/learners/detail`). Listing a school therefore does not disclose every child's address. The internal student id travels in a `POST` body rather than a URL, so it does not reach a server or proxy access log (section 11).

**Applied to the attendance slice (D-030).** An attendance history is a record about a child, so it is scoped as narrowly as the workflow allows rather than by school alone. A teacher may reach attendance **only for the classes they are assigned to**, and that scope is enforced in the database (`can_access_class`) rather than only in the application, so it does not depend on our code being correct. Because taking a register does not require holding `learner.read`, the roster a teacher can see comes from the gated `class_roster` function and contains **only** the learner's id, registration number and name — no date of birth, residential address, guardian contact or portal state crosses that boundary. A teacher holds no `class.read` or `subject.read`, so they cannot browse a class outside their assignments or the school's whole subject catalogue. The school-wide report requires `attendance.report`, which is granted to `school_administrator` only, so a teacher's class-scoped permissions never widen into a school-wide view of any child's attendance. Attendance is a record rather than a state: there is **no delete path at all** — no delete policy exists and no authenticated role holds `DELETE` — so an attendance history cannot be erased, only corrected, and every correction is audited with its actor.

**Applied to the assessment, grading and data-exchange slices (D-031, D-032).** A child's academic record carries the same protections as their attendance. `assessment_results` has **no delete policy and no `DELETE` grant** for any authenticated role, so a mark is corrected by writing it again and every correction is audited — a school cannot quietly erase a poor result. The teacher who marks work holds `assessment.read`, `assessment.manage` and `result.record` but explicitly **not** `grade.manage`, `result.read` or `report.read`: one teacher changing the school's grading scale would change every colleague's marks, and the school-wide view of results stays with the administrator. The score a teacher may record is bounded by the assessment maximum in the database, not only in the form. Grading itself is **school configuration**: `docs/PRD.md` 11 records grading differences between schools as unvalidated, so the platform stores a school's own bands and, where none are configured, reports a percentage with **no grade** rather than inventing a threshold.

**Export is treated as a disclosure, not a read.** Exporting requires `learner.export` or `report.export` rather than `learner.read`, because the file carries residential addresses and guardian phone numbers out of the system. Exports are bounded (5000 rows, a 366-day window), served `no-store`, and **recorded in the audit trail by the database** through a `SECURITY DEFINER` function whose only actor is the verified session — so an export can be neither omitted from the audit log nor attributed to somebody else, and a caller with no active membership cannot record one at all. The CSV writer defuses a leading spreadsheet formula character (`=`, `+`, `-`, `@`) with an apostrophe, because a cell beginning `=` is executed when the file is opened in a spreadsheet and a child's name arriving from a school's own records is untrusted input.

**Bulk import does not create a new write path.** Every imported row is validated by the same parser as the single-student enrolment form and written by the same trusted operation on the caller's session client, so Row Level Security, the composite foreign keys and the uniqueness constraints apply unchanged. Batches are bounded (100 usable rows, 2 MB) because each row is two database writes on the slow connections these schools have.

**Technical issue reports leave the platform by email (D-048).** An administrator-only report contains the issue text, the affected page, the school name and the reporter's identity. After the row is stored under Row Level Security, the server posts that text to Resend's HTTPS API so the platform owner receives it. The API key is server-only, the report body is never logged, and a provider failure does not delete the stored row. Because the message leaves the platform's database, an administrator is told not to include learner or guardian information. Resend is a processor to include in the outstanding third-party review below.

## 5. Ghanaian Legal and Regulatory Review

Before production launch, assess the applicability of the Ghana Data Protection Act, 2012 (Act 843), and any other relevant legal or regulatory requirements.

Confirm, with qualified advice where necessary:

- Whether and how the responsible organization must register or otherwise comply with applicable requirements.
- The lawful basis and purpose for each category of personal data.
- Transparency and privacy-notice requirements.
- Requirements relating to children and information about guardians.
- Data-subject access, correction, objection, and deletion rights, where applicable.
- Retention and secure disposal requirements.
- Processor, hosting, and third-party service arrangements.
- International data transfers and cross-border processing.
- Breach reporting and notification obligations.
- Requirements for school agreements and responsibilities.

Do not assume that school approval alone resolves every privacy obligation. Do not represent the platform as legally compliant until the relevant assessment has been completed.

## 6. Authentication and Account Security

Use a supported authentication provider and secure session-handling practices.

Requirements include:

- Secure password handling through the authentication provider.
- Appropriate email or other identity verification.
- Safe account-recovery flows.
- Session expiration and revocation behavior.
- Protection against account enumeration where appropriate.
- Appropriate rate limits on authentication-related operations.
- Stronger authentication for privileged accounts where supported and justified.
- Secure handling of invitations and membership changes.
- Clear behavior when an account is disabled or a membership is revoked.

Never store plaintext passwords or implement a custom password-storage mechanism.

Do not rely on hiding routes, buttons, or navigation items to protect data.

**Self-registration control (verified 2026-10-12 against `school-management-dev`).** Public sign-up is disabled on the project, and a `Before User Created` Auth Hook refuses any account creation that the platform server did not provision (the server stamps `app_metadata.provisioned_by`). This protects the internal `students.invalid` identity namespace used by D-020 from being populated by any public path and is defence in depth behind the disabled sign-up setting. The hook runs on the sign-up path; the service-role admin API is protected by the server-only secret key and by this policy (server-mediated provisioning). **Staff invitation credentials (D-025).** Staff invitations use a shareable single-use activation link rather than email delivery. The link carries a 32-byte random bearer credential in its URL **fragment**, so an ordinary HTTP request — and therefore a server, proxy or analytics access log — never receives it; the credential is sent to the server only in POST bodies and is never logged. Only a keyed HMAC of it is stored (server-only `staff_invitations`, RLS enabled with no policies, `anon`/`authenticated` revoked), alongside a 72-hour expiry, with revocation and single-use enforced server-side. Acceptance is unauthenticated — possession of the link is the credential — but cannot be redirected: the school, recipient and role come from the stored invitation, never from the request. Because the link is shared out of band rather than delivered to the mailbox, acceptance does **not** prove control of the email address; this residual risk is recorded and accepted in D-025 and is bounded by the school/role/permission checks, since an accepted account still receives only the invited role in the named school. The staff-auth live suite (`tests/live/09-staff-auth.mjs`) and the `staff_invitations` database invariants (`tests/database/enrolment-foundation.test.ts`) cover this flow. **Staff invitation management surface (D-026).** The `/dashboard` page and its read-only `GET /api/staff/invitations` list are the only places invitations are displayed. Both resolve the caller's school from the caller's own active membership and require the `member.manage` permission server-side — never a school id from the request — and the list is bounded to the 200 most recent rows of that one school, returning status, role and timestamps but **no credential hash and no activation link**. A shared link therefore cannot be read back out of the app by anyone, including its issuer: it exists only in the response that created it, and revocation remains the control that kills a link already in circulation. The `/dashboard` session gate is a user-experience redirect only (streamed behind a `<Suspense>` boundary under Partial Prerender); the page performs no authorization, and the API repeats the identity, school and permission checks on every action. Covered by `tests/live/10-staff-dashboard.mjs`: 401 without a session, 403 for a role without `member.manage`, cross-school non-disclosure of the list, and cross-school revoke refusal. **Student enrolment surface (D-018, D-027).** Student records (a child's name, date of birth, address, guardian contact and identifiers) are the most sensitive data the first workflow handles. `/dashboard/learners` and its two read endpoints (`GET /api/staff/classes`, `GET /api/staff/learners`) plus the write endpoint (`POST /api/staff/learners`) all resolve the school from the caller's own active membership — never from the request — and check a permission server-side (`class.read`, `learner.read`, `learner.create`). Unlike the invitation surface, the enrolment writes deliberately run on the caller's **session client rather than the server-only secret key**, so Row Level Security on `learners` and `learner_class_placements` and the composite foreign keys keep every read and write inside one school even if the handler were bypassed; a placement in another school's class is refused before any write. The learner list is paged (25 rows) with `Cache-Control: no-store` and is returned only to a caller holding `learner.read` in that school. Nothing in the surface hard-deletes a learner (there is no delete policy), matching the deactivate-never-delete rule (D-023). Covered by `tests/live/11-enrolment.mjs`: 401 without a session, 403 for a permission-less teacher, 400 for invalid input and another school's class, 409 for a duplicate registration number, and assertively no cross-school leak of students or classes.

## 7. Authorization and Tenant Isolation

Use defense in depth:

1. Authenticate the caller.
2. Resolve the relevant school context.
3. Verify active membership.
4. Check the permission required for the operation.
5. Enforce database-level restrictions, including RLS.
6. Validate record ownership and relationships.
7. Return only the information the caller is permitted to access.

School-level permissions and platform-level administrative permissions must be separate.

Do not trust a role or school identifier supplied by the browser without trusted verification.

Test isolation using at least two separate schools with separate users and records. Include attempts to read, create, update, delete, export, and download records across school boundaries.

## 8. Secrets and Environment Variables

Secrets must remain in trusted server-side environments or approved secret-management systems.

Never commit real secrets to source control or expose them through browser bundles, public environment variables, screenshots, logs, or generated documentation.

Treat service-role keys, database credentials, payment-provider secrets, email-provider credentials, and signing secrets as highly restricted.

Maintain an `.env.example` containing placeholder names and safe example values only.

The coding agent must not read, print, copy, or disclose real `.env` files or secret values. If a task requires configuration, it should identify the required variable names and instruct the owner to configure them through the approved mechanism.

Public client configuration must be distinguished from actual secrets. A key being visible in client code does not make all associated backend resources safe; access must still be enforced by appropriate policies.

If a secret is accidentally exposed, stop using the compromised secret, rotate or revoke it through the provider, assess possible misuse, and document the remediation.

## 9. Application Security

Implement and test protections appropriate to the confirmed framework and deployment:

- Context-aware output encoding and XSS prevention.
- Parameterized database operations.
- Strict server-side input validation.
- Appropriate CSRF protections where relevant to the chosen authentication and request model.
- Secure session and cookie settings.
- Safe redirect handling.
- Access-control checks on every sensitive operation.
- Dependency vulnerability review.
- Safe error responses.
- Content Security Policy and other suitable security headers where compatible with the application.
- Protection against unintended mass assignment and over-posting of fields.

Avoid unsafe HTML rendering unless content is sanitized using a suitable, maintained approach and the use case has been reviewed.

Do not assume that a framework automatically protects every custom route or database operation.

## 10. File and Storage Security

Store private school documents in private storage locations with access controls.

Requirements include:

- Validate permitted file types and size limits.
- Do not trust filenames or client-supplied content types.
- Generate safe storage object names.
- Verify the user's permission before upload, download, replacement, or deletion.
- Ensure the file belongs to the authorized school and record.
- Avoid publicly readable links for private documents.
- Use short-lived signed URLs when appropriate.
- Consider malware scanning or other inspection for file types and risks that justify it.
- Prevent executable content from being served in an unsafe context.
- Define retention and deletion behavior for both database metadata and storage objects. The interim framework in D-023 applies until production policy is validated: no permanent deletion merely because a student leaves (leaving is recorded by enrolment state); access to inactive records is restricted; sensitive actions are audited; and no retention period is set without a documented purpose.

Test storage policies independently from database RLS. A protected database row does not automatically protect a storage object.

## 11. Privacy in Logs, Analytics, and Error Reporting

Collect only the telemetry required to operate and improve the service.

Do not send learner names, assessment results, contact details, or other sensitive school data to analytics or error-reporting services unless the data flow is justified, reviewed, and appropriately protected.

Never log credentials, authentication tokens, full payment credentials, or unnecessary personal information.

Use access controls and retention limits for logs. Review what information is sent to monitoring and analytics providers before enabling them in production.

## 12. Offline and Device Security

The application may be designed for low-connectivity environments, but offline access must be explicitly scoped and tested.

Do not cache all school records by default.

For every offline workflow, document:

- The specific data that may be stored locally.
- Who can access it on the device.
- Whether it is stored persistently.
- How long it remains available.
- How synchronization and conflicts are handled.
- What happens after logout, membership revocation, or school switching.
- How local data is cleared where feasible.
- What happens when the device is shared or lost.

Sensitive records must not be made available offline simply for convenience. The offline design must preserve authorization and data-integrity guarantees as far as technically possible.

## 13. Backups, Exports, and Data Recovery

Backups and exports are additional copies of sensitive data and must be protected accordingly.

Define:

- Who may initiate exports and backups.
- Which data each export contains.
- Where files are stored.
- How access is restricted.
- How long copies are retained.
- How copies are securely disposed of.
- How recovery is tested.
- How restoration affects audit history and consistency.

Before performing a production restore or destructive recovery operation, obtain explicit authorization and follow the documented recovery procedure.

## 14. Incident Response

Before production launch, define an incident-response process that includes:

1. Detect and record the incident.
2. Assess affected systems, schools, accounts, and data.
3. Contain the incident and revoke compromised access where necessary.
4. Preserve relevant evidence securely.
5. Restore safe operation.
6. Determine the root cause.
7. Assess legal, contractual, and notification obligations.
8. Communicate with affected parties as required.
9. Implement corrective measures.
10. Document lessons learned and verify the fixes.

Do not promise that a breach has been contained until the evidence supports that conclusion.

## 15. Security Testing and Release Gates

Before production, test at minimum:

- Cross-school access attempts.
- Role escalation attempts.
- Inactive membership access.
- RLS policies for reads and writes.
- File storage authorization.
- Authentication and account recovery.
- Input validation and injection defenses.
- Sensitive error and logging behavior.
- Secret exposure checks.
- Dependency and build checks.
- Backup restoration and recovery procedures.
- Relevant offline and synchronization behavior.

Use a dedicated non-production environment for destructive and security tests.

A passing test suite does not prove complete security. Record known limitations and unresolved risks.

## 16. Production Readiness

Do not launch with known critical authorization failures, cross-tenant data exposure, exposed secrets, or unreviewed destructive data operations.

Before launch, confirm that the privacy notice, data lifecycle rules, incident-response process, backups, access controls, and applicable legal review are complete enough for the intended use.

Security requirements must remain part of ongoing development, testing, deployment, and maintenance.

## 17. Launch Hardening (Batch 1)

This section records the pre-launch security changes and the operational facts an owner needs.

### 17.1 Passwords

One policy (\src/lib/auth/password-policy.ts\) applies wherever a password is set: staff invitation acceptance, learner portal activation, staff password change and portal password change. Passwords are never trimmed or altered.

- Staff, administrators and owners: at least 10 characters. Learners and parents: at least 8.
- Maximum 128 characters for everyone. No composition rules (no forced symbol or digit).
- Rejected: a password equal to or containing the person's email, username or school code; one repeated character; simple sequences (123456..., qwerty...); and a built-in list of common passwords.
- Supabase Auth has one global minimum password length. It must be set to **8** in the dashboard (learners use 8); the application enforces 10 for staff on top of that.

### 17.2 Rate limiting

The previous in-memory limiter was replaced by a database-backed one (\src/lib/security/rate-limit.ts\), because serverless hosting runs many isolated instances. A Postgres function consumes an event per key under an advisory lock, so concurrent requests cannot race past the limit.

- Keys are SHA-256 hashed with the server secret \RATE_LIMIT_SALT\ before they reach the database. The limiter refuses to run in production without that variable.
- Client addresses come from \x-vercel-forwarded-for\, then \x-real-ip\. The first value of a client-supplied \x-forwarded-for\ is never trusted.
- Defaults: sign-in 10 attempts / 10 minutes per IP and 5 / 15 minutes per account; activation and invitation 10 / 10 minutes per IP; password change 10 / 10 minutes per IP and 5 / 15 minutes per account.
- Progressive lockout on one account: after repeated failures the wait grows (1, 2, 5, then 15 minutes).
- Responses are identical whether or not an account exists.
- On a credential endpoint, if the limiter cannot be reached the request **fails closed** with a friendly "try again in a minute" message, and the error is logged without secrets.
- Events older than 24 hours are purged opportunistically and by \purge_rate_limit_events()\ from \/api/health\.

### 17.3 Private file storage

The \school-assets\ bucket is private. The public read policy was removed and replaced by a policy that lets authenticated members read objects whose first path folder is their own school (plus a user's own avatar folder). Notice attachments and headmaster signatures are stored as object paths (an older public URL is reduced to its path) and rendered through short-lived signed URLs: 10 minutes for notice attachments, 1 hour for a report-card signature and staff avatar. Signed URLs are only issued after the reader's existing permission or audience check. A learner can only obtain a notice attachment for a notice addressed to them.

### 17.4 Security headers

\
ext.config.ts\ sends \Strict-Transport-Security\, \X-Content-Type-Options: nosniff\, \X-Frame-Options: DENY\, \Referrer-Policy: strict-origin-when-cross-origin\ and a restrictive \Permissions-Policy\ on every route, and disables \X-Powered-By\. API, dashboard and portal responses are \Cache-Control: no-store\.

The Content-Security-Policy starts in **report-only** mode, with violations sent to the rate-limited \/api/csp-report\ (which stores nothing personal). To enforce it after about a week of clean reports: review the logged violations, fix any legitimate ones, then rename the header \Content-Security-Policy-Report-Only\ to \Content-Security-Policy\ in \
ext.config.ts\. Keep the report-only header off once enforcing (or keep a second, stricter report-only policy) and verify sign-in, dashboards, printing a report card and file previews.

### 17.5 Health check and keep-alive

\GET /api/health\ needs no login, is rate limited, runs one trivial query and purges old rate-limit events. It returns only \{"ok":true}\ (never versions or details). A \ercel.json\ cron calls it once a day so a free-plan database does not pause from inactivity. Vercel's plan limits how often cron may run; adjust the schedule if the plan requires it.

### 17.6 Invitations and activation codes

Invitation links and learner activation codes are single-use and expire (72 hours by default). The stored credential is a keyed hash, the raw value is shown once, and a used, expired or revoked value returns the same uniform failure. The credential is claimed atomically before a password is applied, so concurrent submissions cannot both succeed.

## 18. Licensing, Read-Only Mode and Platform Owner (Batch 2)

- **Licence data is platform-owner data.** `schools.plan_name`, `learner_limit`, `subscription_status`, `licence_expires_on` and `read_only` may be changed only by the service role or a migration: the `protect_school_licence_columns` trigger refuses any signed-in school user's change, so a school administrator cannot raise their own limit, clear read-only mode or extend an expiry.
- **One write gate.** `school_write_allowed(school_id, permission)` is the single source of truth for normal writes. A read-only, expired, suspended or cancelled school is refused, while read, export and erasure permissions remain available. `has_school_permission` combines the membership/role check with this gate, and the learner-limit trigger on `learners` blocks only new or reactivated active learners (never deactivation or erasure).
- **History is server-only.** `school_licences` has RLS enabled, no authenticated policies and no authenticated grants, so licence/payment history is reachable only by trusted server code.
- **Owner identity is a user id.** The owner console accepts only the server-side `PLATFORM_OWNER_USER_IDS` allow-list and requires MFA at AAL2. Email-based owner identity was deliberately removed: an email address is mutable and is a weaker identity than an Auth user id. Owner access is platform-level, separate from school membership, and does not grant access to learner personal data through the app.

## 19. Privacy, Data Rights and Operations (Batch 3)

- **Agreements are evidence.** `school_agreements` is append-only: authenticated users have no insert/update/delete path, acceptance is written by a `SECURITY DEFINER` function that binds the school and user from the session, and a trigger blocks update/delete even for the server key. Acceptance remains possible while a school is read-only or suspended.
- **Erasure is irreversible and reference-safe.** Erasing an inactive learner overwrites personal fields with placeholders, clears free-text report-card remarks, removes portal credentials and stamps `erased_at`. The learner row and academic/attendance references remain, so history is not corrupted; a second erasure is refused. The audit event records that a reason was given but never the reason or the learner's personal data.
- **Export is a disclosure.** A single-learner export is permission-gated (`learner.export`), school-scoped and posts the learner id in the body rather than a URL. It contains no credential hashes.
- **Retention is a school decision with a placeholder default.** `school_retention_settings` stores 1–600 months per school; the 60-month default is a placeholder that requires legal confirmation. Bulk erasure is bounded to 50 learners per call and requires an explicit confirmation phrase.
- **Backups are copies of personal data.** `scripts/backup-export.mjs` exports with the server key and writes a manifest with row counts for verification; backups and exports must be stored with restricted access and disposed of under the same retention rules. `scripts/offboard-school.mjs` supports school off-boarding.
- **Abuse protection is server-side.** All of the above run behind the database-backed rate limiter, whose table and functions are revoked from `anon` and `authenticated` (service role only).
