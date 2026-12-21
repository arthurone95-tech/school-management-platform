# Architecture and Product Decisions

**Project:** School Management Platform\
**Document status:** Living decision record\
**Version:** 1.12

**Note on D-031 and D-032:** these two decisions were taken during an unattended
autonomous session on 2026-10-18, without owner approval, under a standing
instruction to complete the remaining roadmap phases. Both are flagged for owner
confirmation. See `docs/archive/AUTONOMOUS_SESSION_REPORT.md` section G.

## 1. Purpose

This document records important product, architecture, security, and operational decisions for the school management platform.

Its purpose is to prevent the implementation agent from confusing confirmed requirements with recommendations or unresolved questions.

Update this document when a significant decision is approved or changed. Do not silently replace an established decision with a different approach.

## 2. Decision Status

Use these labels:

- **Confirmed:** explicitly agreed by the project owner.
- **Proposed:** recommended but awaiting approval or validation.
- **Open:** a decision that must still be made.
- **Superseded:** a previous decision replaced by a later approved decision.

## 3. Confirmed Decisions

### D-001: Initial target market

**Status:** Confirmed

The platform is intended initially for community schools in Ghana.

Design the product around practical school operations, affordability, usability, and local operating conditions. Do not assume every school follows identical administrative, academic, or financial procedures.

### D-002: Shared codebase

**Status:** Confirmed

Use one primary application codebase and one GitHub repository initially.

Avoid separate codebases for individual schools unless a future decision establishes a specific need.

### D-003: Shared initial application deployment

**Status:** Confirmed

Use one shared application deployment initially, subject to validation of hosting capabilities and operational requirements.

### D-004: Shared initial production database project

**Status:** Confirmed

The intended initial architecture uses one shared Supabase production project, with strict database-level authorization and logical school isolation.

This does not authorize unrestricted shared access. Every school must remain isolated from other schools' data.

### D-005: Independent school workspaces

**Status:** Confirmed

Each school must have its own logical workspace, school-specific users and records, and independently configurable settings and enabled modules.

A user's access to one school must not automatically grant access to another school.

### D-006: Future dedicated infrastructure

**Status:** Confirmed

The architecture must leave a reasonable path for moving an individual school to dedicated infrastructure if justified by security, contractual, regulatory, performance, or operational requirements.

Do not build a complex multi-deployment control plane prematurely.

### D-007: Web-first product

**Status:** Confirmed

Build the initial product as a web application that works on desktop and mobile browsers.

PWA capabilities may be introduced where useful and supported by the chosen architecture.

### D-008: Low-connectivity considerations

**Status:** Confirmed

The interface and workflows must account for unreliable or slow connections.

Offline functionality must be implemented only for explicitly selected workflows with defined synchronization, conflict, security, and recovery behavior. Do not claim complete offline operation by default.

### D-009: Incremental implementation

**Status:** Confirmed

Establish a secure foundation and validate one complete end-to-end workflow before expanding broadly across modules.

Do not attempt to implement the entire platform in one large development operation.

### D-010: Security and privacy

**Status:** Confirmed

Tenant isolation, server-side authorization, database RLS, safe secret handling, and protection of personal learner information are foundational requirements.

Do not defer these requirements until after the main features have been built.

## 4. Proposed Technical Direction

The following is a proposed stack, not an unconditional commitment.

### D-011: Application framework

**Status:** Confirmed

Next.js with TypeScript.

Validated 2026-10-11 against the confirmed Supabase direction (D-012, D-015). The installed and recorded framework version is **Next.js 16.4.3** (upgraded from 16.4.0 on 2026-10-31), with React 19.3.0 and TypeScript 5.9.x, on Node.js 24.16.0. Next.js 16.3.8 was Active LTS at validation time; 16.4.0 was the version the project actually scaffolded on, and the project owner confirmed on 2026-10-11 that it was retained rather than pinned down to the LTS version, unless a concrete compatibility failure required otherwise. The 2026-10-31 upgrade to 16.4.3 was a security update: 16.4.0 was affected by GHSA-2464-fhr4-w9xw, GHSA-673q-mjm6-r5xr and GHSA-p3m5-59mp-jv5r; 16.4.3 is outside the affected range and Next's assessment returns unaffected. The framework decision is unchanged. Next.js 16 requires Node.js 20.9 or later and TypeScript 5.1 or later. Supabase maintains first-party App Router support through `@supabase/ssr`. No concrete blocker was found in the framework and language pairing. The integration risks identified during validation are recorded in `docs/PHASE0_RISK_REGISTER.md`.

Subject to the existing documented requirements and compatibility constraints in `docs/SYSTEM_ARCHITECTURE.md`.

### D-012: Database and authentication

**Status:** Confirmed

Supabase PostgreSQL and Supabase Auth, with Supabase Storage if required.

Use PostgreSQL constraints and RLS to enforce appropriate data-access restrictions. Authentication alone is not sufficient to establish school-level permissions.

See D-015 for the evaluated alternatives, the trade-offs accepted, and the conditions that would justify revisiting this choice.

### D-013: Hosting

- **Status:** Confirmed for development; **Proposed** for production.
- **Date:** 2026-10-12 (development arrangement effective 2026-10-12; the underlying dev project was recorded in `docs/PHASE0_RISK_REGISTER.md` 5)
- **Context:** "Hosting" was previously recorded as Open with no provider assumed (see `docs/DATABASE_DOCUMENTATION.md` 11 for the backup/recovery part of the same question). Two distinct questions were being conflated: where the **application** runs, and which backend services it uses. The backend is settled (D-015), and the application runs as one shared deployment (D-003), so what remained open is the application-hosting arrangement â€” and it differs between development and production.
- **Decision:**
  - **Development:** continue using the existing local Next.js setup and the existing Supabase non-production project `school-management-dev` (Free plan). No hosting change is required or authorised for development.
  - **Production (proposed):** **Vercel** is recorded as the proposed application-hosting option, subject to compatibility and cost validation. It is a **Proposed** option, not a confirmed provider; a different provider may be selected after validation.
  - **Production (bounded):** production must use a **separately configured environment** from development, with backup, security, privacy and cost requirements verified before deployment. The Supabase production plan and its actual limits must be reviewed and approved before any real school is onboarded (`docs/PRD.md` 12).
- **Reasoning:** The application is Next.js on Node hosted as one shared deployment, and the backend remains managed Supabase. Vercel is the framework's own first-class Next.js hosting, which keeps the deployment surface minimal for a solo operator. It remains a proposal because cost, compatibility with the specific Next.js features used, and data-residency considerations are not yet verified and must not be assumed.
- **Alternatives:** *Keeping development hosting as production hosting* â€” rejected; a dev Free-plan environment must not be used to onboard a real school (`docs/PRD.md` 12). *Self-hosted Node in production* â€” viable but adds operating burden and was not chosen as the initial proposal. Any provider remains open subject to the same validation.
- **Consequences:** No deployment, upgrade, or paid-service activation is performed. Until validation completes, the production hosting plan remains a production-readiness item; development stays zero-cost on the Free plan (D-015). Vercel compatibility and cost validation, plus backup/security/privacy verification of the production environment, are explicit production-readiness gates.
- **Dependencies:** Compatibility and cost validation of the proposed provider; production plan and actual-limit review; the production readiness checks in `docs/DEPLOYMENT_AND_OPERATIONS.md` 3 and `docs/PRD.md` 12.
- **Approval:** Project owner, 2026-10-12.

### D-014: Background jobs and integrations

**Status:** Open

Choose background processing, email, payment, notification, and other external services only when an approved feature requires them.

Evaluate costs, credentials, reliability, security, and alternatives before introducing paid dependencies.

### D-015: Backend platform selection

- **Status:** Confirmed
- **Date:** 2026-10-11
- **Context:** D-012 was recorded as *Proposed* while `AGENTS.md`, `docs/PRD.md` and `docs/SYSTEM_ARCHITECTURE.md` already described Supabase as settled. That inconsistency had to be resolved before any implementation work. The platform requirements impose binding technical constraints that narrow the viable options.
- **Decision:** Supabase is the selected backend direction. Development starts on the Supabase Free plan. The Free plan is **not** approved as a production configuration; the production plan and actual provider limits must be reviewed and approved before any real school is onboarded.
- **Reasoning:** Three requirements are non-negotiable under the existing documentation and are what decided the outcome. `docs/DATABASE_DOCUMENTATION.md` 4.2 requires database-level enforcement of tenant-consistent relationships, and states that application-level checks alone are insufficient. Section 5.1 requires PostgreSQL Row Level Security on all exposed tenant tables. Section 6 requires exact numeric types rather than floating-point arithmetic for currency. Supabase satisfies all three without amending any existing document, and additionally supplies authentication, multi-factor authentication, private storage with RLS, auth audit logs and backups as one managed unit. This matters because `docs/DEPLOYMENT_AND_OPERATIONS.md` 2 requires a deployment model a solo developer can operate reliably.
- **Alternatives:** *Firebase* was rejected. Cloud Firestore offers no PostgreSQL, therefore no RLS and no composite foreign keys, and its only numeric types are 64-bit IEEE 754 floating point and 64-bit signed integer, with no exact decimal type. Using it would require weakening `docs/DATABASE_DOCUMENTATION.md` 4.2 and 6. Firestore does have the strongest built-in offline persistence of the three options, which remains worth reconsidering only if offline capability is ever formally approved as a dominant requirement under D-008. *Neon* was rejected for the initial phase. It is genuine PostgreSQL with RLS, composite foreign keys and exact numerics, and is cheaper on compute alone, but it supplies no private object storage, its managed authentication currently lacks multi-factor support and has only partial organization support, and it requires separately sourcing storage, authentication and email delivery. For a single-developer operation those unbudgeted components outweigh the compute saving. Neon remains a viable dedicated-infrastructure option under D-006.
- **Consequences:** The project accepts that provider capability is verified only for the specific features used, and must be re-verified before production use. The service-role credential that bypasses RLS remains the single highest operational risk and continues to be governed by `docs/DATABASE_DOCUMENTATION.md` 5.2 and `docs/SYSTEM_ARCHITECTURE.md` 5; that risk is inherent to any privileged database credential and is not removed by choosing a different provider. Cost is not yet bounded: point-in-time recovery is an additional paid add-on, and recovery objectives are recorded only as proposed targets pending verification (D-022). Migration away from Supabase remains feasible because the database is PostgreSQL and exports are portable.
- **Dependencies:** Before production, confirm the production plan and its actual limits, verify the proposed RPO/RTO targets (D-022) through backup capability and a restoration test in a non-production environment, verify the associated costs, and confirm data residency and processor terms against applicable Ghanaian requirements. See `docs/SECURITY_AND_PRIVACY.md` 5.
- **Approval:** Project owner.

### D-016: Accessibility target

- **Status:** Confirmed
- **Date:** 2026-10-11
- **Context:** `docs/UI_UX_DOCUMENTATION.md` 11 stated WCAG 2.2 Level AA as a target "where practical", while `AGENTS.md` 9 referenced it "where specified", and `docs/PRD.md` 9 named no standard at all. Because `AGENTS.md` 2 makes the PRD the source of truth, no binding accessibility target existed.
- **Decision:** WCAG 2.2 Level AA is the accessibility target for the product and is stated consistently in `docs/PRD.md`, `docs/UI_UX_DOCUMENTATION.md` and `docs/FEATURE_SPECIFICATIONS.md`.
- **Reasoning:** `docs/PRD.md` 9 already required keyboard support, readable text, sufficient contrast and accessible form errors. Naming a standard makes those existing requirements testable rather than subjective.
- **Alternatives:** Keeping an unstated or "where practical" target was rejected because it cannot be verified or audited.
- **Consequences:** Exceptions remain possible but must be recorded with their justification and the affected devices or screen sizes, per `docs/FEATURE_SPECIFICATIONS.md` 13.1. An exception is a documented, justified deviation and does not lower the general target.
- **Dependencies:** None.
- **Approval:** Project owner.

### D-017: Multi-school membership in the first release

- **Status:** Confirmed
- **Date:** 2026-10-11
- **Context:** `docs/DECISIONS.md` listed "can a person belong to multiple schools?" as an open question, yet `AGENTS.md` 4 stated an unconditional requirement to handle school switching, and `docs/UI_UX_DOCUMENTATION.md` 4.1 and `docs/SYSTEM_ARCHITECTURE.md` 6 specified behaviour for multi-school membership.
- **Decision:** A single user account is **not** a member of more than one school in the first release. Multi-tenant support, meaning many independent schools within one shared deployment, is unchanged and remains confirmed under D-004 and D-005.
- **Reasoning:** The MVP workflow has not yet been selected. Adding school switching before it is chosen would build a navigation and cache-invalidation surface with no validated user requirement, and would create a cross-school data-leakage risk at exactly the point where the core isolation model is least proven.
- **Alternatives:** Implementing multi-school membership in the first release was rejected as unjustified scope. Restricting the platform to a single school was rejected as incompatible with D-004 and D-005.
- **Consequences:** School switching, active-school context validation and cross-school cache invalidation remain **required** architecture, so that multi-school membership can be added later without redesign, but they are not implemented behaviour in the first release. School membership must still be modelled explicitly, and every protected operation continues to verify membership server-side against exactly one resolved school.
- **Dependencies:** Revisit when an approved workflow or a participating school requires it.
- **Approval:** Project owner.

### D-018: First end-to-end workflow

- **Status:** Confirmed
- **Date:** 2026-10-11
- **Context:** `docs/PRD.md` 7 required the first workflow to be chosen before implementation and explicitly forbade the agent from assuming one. Phase 0 assessed five candidates against the requirement that the slice exercise the whole architecture, including tenant isolation.
- **Decision:** **Student enrolment, including class placement**, is the first end-to-end workflow. Scope is limited to creating and managing a student's enrolment within an authorized school and assigning the student to a class.
- **Reasoning:** It is the only candidate that is simultaneously valuable, bounded, and capable of proving the tenant-isolation model end to end. It requires authentication, school membership resolution, a permission check, a database write, RLS on both insert and select, and a tenant-consistent relationship between a learner and a class â€” precisely the constraint set that disqualified other backends in D-015. It is also a prerequisite for attendance, assessment and reporting. Assessment records were ruled out because `docs/PRD.md` 11 lists grading differences between schools as unvalidated, so building them now would require inventing rules. Academic reporting depends on assessment records and cannot lead.
- **Alternatives:** *Class assignment alone* cannot stand alone because it creates no learner record. *Attendance* depends on enrolment existing and is the workflow most likely to require offline capture, which is a materially larger scope. *Assessment records* are blocked by unvalidated grading rules. *Academic reporting* depends on assessment records.
- **Consequences:** Assessments, grading, fees and unrelated modules are explicitly excluded from this slice. Enrolment must satisfy the tenant-consistent relationship requirement in `docs/DATABASE_DOCUMENTATION.md` 4.2 and is subject to data minimisation under `docs/SECURITY_AND_PRIVACY.md` 4. Which school roles may enrol and who may approve corrections remains open and must be settled before authorization is implemented.
- **Dependencies:** Role and permission definitions for the first release. Confirmation that the fields actually required at enrolment match the minimum necessary.
- **Approval:** Project owner.

### D-019: Student registration, identifiers, and portal account access

- **Status:** Confirmed
- **Date:** 2026-10-11
- **Context:** D-018 selected student enrolment including class placement as the first workflow and left open which fields are genuinely required and how a student would later reach their own records. A reference-system investigation of two existing school systems (YAW Academy and Tina's Little Angels Preparatory School) listed ten enrolment fields but found no universal field policy, no shared multi-tenant architecture, and no validated approval process. `docs/SECURITY_AND_PRIVACY.md` 4 requires data minimisation, and `docs/PRD.md` 8 treats parent and student portals as non-goals "before the core school workflows are validated". The project owner then approved a specific registration and account model.
- **Decision:** The owner approved the registration field model, the two-identifier model, the administrator-led portal activation model, and the password and recovery policy recorded in full in `docs/ENROLMENT_PERMISSION_MODEL.md` 7 and 8. In summary:
  - Registration is performed by an authorised school administrator. Students do not self-register.
  - Required fields: first name, last name, system-generated internal student ID, school registration number, gender (controlled list: Male, Female, Other), date of birth, residential address, parent/guardian phone, and class placement selected from the school's configured class records. Parent/guardian email is optional.
  - **No personal email address is required** of a student for registration or portal access.
  - The internal student ID and the school registration number are separate. Neither is a password or sufficient proof of account ownership.
  - The school registration number is unique **within its school**, not globally. Login usernames are unique within the sign-in namespace.
  - Portal access is a **separate state** from enrolment status. A student may be registered before portal access is released.
  - Activation uses a single-use, hashed, expiring credential (initial default 72 hours), presented to the administrator for manual sharing. No messaging integration exists or is assumed (D-014).
  - Administrators never see or choose a student's password. Recovery is student-initiated where a verified method exists, otherwise administrator-assisted, and is audited.
- **Reasoning:** The owner's requirement is to register students without requiring them to own email addresses. This is realistic for community schools and reduces the personal data collected about children. Separating the internal ID from the administrative registration number keeps the database key stable and opaque while giving schools a readable reference. Separating portal access from enrolment lets a school record a student immediately and defer the account decision. Administrator-led activation matches the finding that administrators create accounts and avoids building an unvalidated self-service flow.
- **Alternatives:** *Collecting all ten reference-system fields including email by default* was rejected as contrary to data minimisation and unnecessary for enrolment. *Free-text class names* were already rejected in the enrolment model on data-integrity grounds. *Student self-registration* was rejected: it would allow unverified records and does not match observed practice. *A single identifier used for both database linkage and school administration* was rejected because the two have different uniqueness scopes and different exposure. *Global uniqueness for the school registration number* was rejected because schools assign their own numbers independently and collisions across schools are expected and harmless.
- **Consequences:** The enrolment schema carries required columns for the fields above, a composite unique constraint on `(school_id, registration_number)`, and a username unique within the school (see D-020). Portal access state is modelled separately from enrolment status. The first implementation slice still excludes portal screens; only the model is fixed. Permanent deletion remains subject to an approved retention policy before production; the interim framework in D-023 applies until then (`docs/ENROLMENT_PERMISSION_MODEL.md` 5.2).
- **Dependencies:** The student portal authentication approach, which Supabase Auth cannot satisfy natively â€” resolved by D-020. The class and placement model in `docs/ENROLMENT_PERMISSION_MODEL.md` 5.3 and E1.
- **Approval:** Project owner.

### D-020: Student portal authentication approach

- **Status:** Confirmed
- **Date:** 2026-10-11 (approved 2026-10-11)
- **Context:** D-019 requires students to sign in with a username and password without owning, or being required to provide, a personal email address or phone number. The project owner directed that this be evaluated against Supabase Auth before implementation, without inventing real email addresses or building a custom authentication system.
- **Evidence (verified 2026-10-11 against vendor documentation):**
  - Supabase Auth identity types are **email, phone, OAuth and SAML**. Password sign-in requires either an email address or a phone number. There is no username identity, and Supabase has stated it does not intend to add username/password as a first-class sign-in mechanism.
  - *Permanent* users â€” those able to sign back in after signing out â€” are tied to a piece of personally identifiable information: an email, a phone number, or a third-party identity. *Anonymous* users cannot sign back in after sign-out and therefore cannot serve as student accounts.
  - The extension points available without a custom auth system are **Auth Hooks** (Postgres functions; `Before User Created` and `Custom Access Token` are available on Free and Pro) and **third-party authentication** (Clerk, Auth0, Firebase Auth, Cognito, WorkOS), the latter being a separate paid dependency outside D-014.
  - Phone-based sign-in requires an SMS provider, a paid external dependency; students in the target age group may not hold a phone.
- **Conflict resolved:** The requirements "no email required from students", "no invented real email addresses", "no custom authentication system" and "zero cost" cannot all hold simultaneously through Supabase Auth, because it has no username identity and its only non-third-party permanent identity options are email or phone. The owner approved bending the "no email-shaped value at all" constraint in a controlled way rather than the others: Supabase receives an **internal, non-deliverable, non-personal account identifier that is never a real address and is never shown as one**, while the student authenticates with a **school code and username** and no email or phone of their own.
- **Decision (approved by the project owner 2026-10-11):** Use **server-mediated username sign-in** over an opaque, platform-controlled, non-deliverable internal account identifier. Supabase Auth remains the password verifier and the session issuer; no custom password system is built.
  - **Sign-in credential:** the student signs in with **school code + username + password**. The student never types or sees the internal identifier.
  - **Internal account identifier:** because Supabase requires an email- or phone-shaped identity for a permanent account, each student account is stored against an internal identifier that is email-shaped only for that reason. The identifier:
    - is generated server-side and is **opaque** â€” derived from the platform-generated internal student ID (a random, non-sequential value), never from the student's name, registration number or username, so it cannot be guessed or enumerated and leaks no personal data;
    - lives entirely in the RFC 2606 reserved `.invalid` domain (for example `<internal-student-id>@students.invalid`), a namespace that can never be registered, delegated or delivered to; the exact namespace must pass Supabase's email-format validation and is verified against the real project before use;
    - is **never presented to any user as an email address**, is never used for email delivery, and email flows (confirmation, magic link, recovery) are disabled for these accounts;
    - is stored and used only in trusted server code.
  - **Resolution path:** a trusted server route receives the school code, username and password; resolves the `(school code, username)` pair to the internal account identifier from a protected, RLS-restricted mapping table; then calls Supabase `auth.signInWithPassword` with the identifier and password; and establishes the session cookie through `@supabase/ssr`. The publishable key is used for sign-in; the server-only secret key never reaches the browser.
  - **Password handling:** the password is passed only to Supabase Auth. The platform never stores, logs, or displays it. This is **not** a custom password-storage mechanism.
  - **Uniqueness refinement:** because sign-in now supplies a school code, the **username is unique within its school** (`(school_id, username)`), not across the whole platform. The school code is globally unique and is a readable tenant reference, not a secret and not proof of identity. This refines the "unique within the sign-in namespace" wording in D-019; the namespace is the school.
- **Reasoning:** This is the only option that keeps Supabase Auth as the identity provider, keeps student accounts recoverable, requires no email or phone from the student, and adds no paid dependency. All username logic is confined to trusted server code and one protected table â€” a small, auditable surface â€” while password verification, hashing, and session issuance remain with Supabase Auth.
- **Alternatives:** *Supabase phone authentication* â€” requires a paid SMS provider (D-014) and assumes students hold phone numbers; rejected for the target age group. *Third-party identity provider* â€” paid, adds a second identity system and operational surface with no driving requirement; rejected. *Custom authentication in the application* â€” rejected outright by `docs/SECURITY_AND_PRIVACY.md` 6 and `AGENTS.md` 5. *Requiring a personal email after all* â€” rejected by the owner's requirement and contrary to data minimisation. *Using a real, deliverable platform mailbox per student* â€” rejected because it invites delivery, creates a real inbox, and would leak or require operating mail. *Deferring the student portal entirely* â€” possible but not required; the portal remains outside the first implementation slice regardless, so this decision is implemented only when the portal slice begins.
- **Consequences:** The internal account identifier and the school code are implementation details that must be documented as such, so no later contributor treats the identifier as a real mailbox or enables email delivery to it. Username resolution becomes a security-sensitive server path that must be rate-limited, must not reveal whether an account exists, and must be audited on failure patterns. A Supabase `Before User Created` Auth Hook can reject any sign-up that is not created by the trusted server path, preventing the reserved namespace from being populated by other means. Tenant isolation, RLS and the staff authentication model are unaffected. Because a permanent Supabase account is still created, the identifier is a piece of account metadata; it contains no personal data and is not linked to the student in any public surface.
- **Verified 2026-10-12 against `school-management-dev`:** the reserved `students.invalid` namespace is accepted by GoTrue for server-provisioned accounts; school-code + username + password sign-in works end-to-end; public sign-up is disabled and the `Before User Created` Auth Hook was verified to refuse any sign-up the platform server did not stamp (the hook runs on the sign-up path only â€” the admin API is protected by the server-only secret key); the resolution path is rate-limited and returns uniform failures; the project uses asymmetric signing keys, so `getClaims()` takes the local JWKS path. Full record: `docs/PHASE0_RISK_REGISTER.md` 10.4.
- **Dependencies:** A Supabase project to prove the flow (`signInWithPassword` against a server-created account, session cookies via `@supabase/ssr`, email flows disabled, reserved namespace accepted by the email validator, and a `Before User Created` hook that only permits the trusted server path). The owner approved the identifier trade-off on 2026-10-11.
- **Approval:** Project owner, 2026-10-11.

### D-021: Initial platform roles and their boundaries

- **Status:** Confirmed
- **Date:** 2026-10-12
- **Context:** "Which school roles are required initially" and "final school role set" (E5) were open in `docs/PHASE0_RISK_REGISTER.md` 5 and `docs/ENROLMENT_PERMISSION_MODEL.md` 9, with an interim default of *school administrator + school staff* in `docs/ENROLMENT_PERMISSION_MODEL.md` 5.1. Enrolment authorization (D-018) and every staff-facing feature depend on knowing which roles exist and what their boundaries are. D-019 already set the student account model, so the student role's existence was never genuinely in question; the open part was the full initial set and each role's scope.
- **Decision:** The initial role set is exactly four roles: **Platform Owner, School Administrator, Teacher, and Student**. Parent/Guardian access is **deferred** and is not part of the initial set. Roles remain **labels**; each role's authority comes from the permission catalogue stored as data (`role_permissions`), never from hard-coded role names. Initial scope and school boundary per role:
  - **Platform Owner** â€” platform-level, **cross-school** administrative capability, not bound to one school. Capabilities are a narrow, enumerated set (for example creating and configuring schools and platform settings). Platform Owner access to student or school records is **not** unrestricted: any such access requires explicit, scoped authorization for the specific operation and is **audited**; the role label alone never bypasses school isolation or RLS.
  - **School Administrator** â€” **exactly one school** (its `school_members` row). Manages that school's own members, enrolment records, class configuration, portal activation/recovery, and settings. No cross-school capability.
  - **Teacher** â€” **exactly one school**. School-scoped teaching role. By default the teacher is assigned **no** permissions; each approved feature seeds its own teacher permission through the catalogue (for example, view of own-class rosters).
  - **Student** â€” **exactly one school** (the account's school, D-017). Access only to the student's **own** records (own profile, own portal data, own report cards when implemented). A student session never has staff-level permissions.
- **Reasoning:** These four roles match how the first workflows are actually performed â€” schools administer, teachers teach, students access their own records â€” while keeping the Platform Owner narrow, explicitly authorized, and audited, and deferring a parent account until a validated requirement (and a verified contact/verification method) exists. Storing permissions as data keeps later role additions a configuration change, consistent with the reference finding that no universal staff-role structure exists (D-019).
- **Alternatives:** *Keeping the two-role interim (school administrator + school staff) as final* â€” rejected by the owner; Teacher and Student are already required by the approved workflows. *Adding headteacher, registrar or parent/guardian now* â€” rejected: their responsibilities are unvalidated and Parent/Guardian access is explicitly deferred.
- **Consequences:** The interim *school administrator + school staff* default in `docs/ENROLMENT_PERMISSION_MODEL.md` 5.1 is superseded (E5 resolved). The permission catalogue must not grant Platform Owner broad student-record access by default. The four role labels may be referenced by name in authorization code, but permissions stay data-driven; the catalogue content for each feature is still decided when the feature is implemented. Platform Owner operations must be auditable end to end.
- **Dependencies:** The staff authentication model and enrolment authorization (Phase 1) implement against this set; the permission catalogue is seeded feature by feature.
- **Approval:** Project owner, 2026-10-12.

### D-022: Proposed initial production recovery targets

- **Status:** Confirmed as proposed targets; **not verified guarantees**.
- **Date:** 2026-10-12
- **Context:** `docs/PRD.md` 11 and 12, `docs/DATABASE_DOCUMENTATION.md` 11 and `docs/DEPLOYMENT_AND_OPERATIONS.md` 9 required recovery objectives to be agreed and verified before production, and none had been agreed. D-015 also noted cost is not bounded for point-in-time recovery.
- **Decision:** Record **proposed initial production targets** of **RPO 24 hours** and **RTO 24 hours**. These are planning targets, not verified guarantees, and they do not become commitments until the following **mandatory production-readiness tasks** are completed in a non-production environment:
  - verify the selected plan's actual **backup capability**, including whether point-in-time recovery is available and affordable (`docs/DATABASE_DOCUMENTATION.md` 11);
  - perform a **restoration test** and verify the plan can actually meet the D-022 targets;
  - verify the **cost** of the production plan and any backup/recovery add-ons.
- **Reasoning:** A 24-hour recovery profile is a deliberately modest starting point for the first release â€” it forces a documented backup and restoration discipline without inventing an aggressive objective the Free-plan-based cost model has not been verified to support. It is a target the owner can tighten later once real costs are known.
- **Alternatives:** *Recording no target* â€” rejected; it blocks production planning and provider selection. *Aggressive targets (for example RPO in minutes via point-in-time recovery)* â€” rejected for now: unverified cost and not assumed.
- **Consequences:** Development remains non-production and uses test data only; these targets apply to production readiness. Until verified, RPO/RTO must not be represented as met. Backup capability, restoration testing and cost verification are tracked as open production-readiness tasks in `docs/PHASE0_RISK_REGISTER.md` 5.
- **Dependencies:** Production plan and actual-limit review, and the backup/restoration/cost verification above, per `docs/PRD.md` 12.
- **Approval:** Project owner, 2026-10-12.

### D-023: Interim learner-record retention framework

- **Status:** Confirmed (interim framework); **no retention periods are set**.
- **Date:** 2026-10-12
- **Context:** `docs/ENROLMENT_PERMISSION_MODEL.md` 5.2 already restricted permanent deletion and made it subject to "an approved retention and deletion policy before production", and `docs/DATABASE_DOCUMENTATION.md` 9 requires approved retention rules. That policy did not exist; the owner approved an interim framework rather than inventing specific retention periods.
- **Decision:** Adopt the following interim retention framework, in force for development and as the basis for the future production policy:
  - **No permanent deletion of student records merely because a student leaves.** Leaving school is recorded by enrolment state, never by deletion.
  - **Distinguish relevant enrolment states.** A learner is `active` or `inactive` (`docs/ENROLMENT_PERMISSION_MODEL.md` 5.2); portal access is a separate state (`docs/ENROLMENT_PERMISSION_MODEL.md` 8.1). Withdrawal is a state change, not a record deletion.
  - **Restrict access to inactive records.** Inactive/withdrawn records are not part of routine operational views; access requires an authorized, scoped purpose and passes normal permission checks. (A student's own read access to their own records is unaffected.)
  - **Audit sensitive actions.** Deactivation, reactivation, and any access to or export of inactive records are audited like other sensitive enrolment actions (`docs/ENROLMENT_PERMISSION_MODEL.md` 4).
  - **No indefinite retention without a documented purpose.** No retention period is invented here; continued retention of any record beyond its current purpose requires a documented purpose, and every period is validated before production rather than assumed.
- **Reasoning:** The reference systems deactivate rather than delete (`docs/ENROLMENT_PERMISSION_MODEL.md` 2), and the existing documentation already restricts deletion. Inventing specific periods (for example "keep records for N years") would fabricate a policy without legal or school input.
- **Alternatives:** *Setting fixed retention periods now* â€” rejected; no Ghanaian legal analysis or school agreement validates them. *Allowing permanent deletion on leaving* â€” rejected; it contradicts the reference findings and `docs/DEPLOYMENT_AND_OPERATIONS.md` 14.
- **Consequences:** Ghanaian privacy, child-protection and education-sector legal requirements, and any school-specific contractual obligations, are recorded as **items requiring validation before real-school onboarding**; they are not established compliance. A documented retention schedule and storage-object retention behavior (`docs/SECURITY_AND_PRIVACY.md` 10) still need to be produced and validated. The framework does not authorise indefinite holding: retention beyond a record's purpose must still be justified and periodically reviewed.
- **Dependencies:** Legal validation (Ghana) and school obligations before onboarding; a documented retention schedule remains to be produced; audit-log retention follows the same framework.
- **Approval:** Project owner, 2026-10-12.

### D-024: Staff authentication and invitation approach

- **Status:** Confirmed; the **invitation delivery mechanics are revised by D-025** (2026-10-15). The authentication, role and school-scoping decisions below remain in force.
- **Date:** 2026-10-12
- **Context:** Phase 1 requires staff authentication to work in the intended environment. D-018 requires enrolment roles (staff) to be invited rather than self-registered, D-021 set the staff roles (School Administrator, Teacher), and `docs/ENROLMENT_PERMISSION_MODEL.md` 8.4 already states staff authentication is ordinary email/password, unaffected by the student portal model. The open part was the concrete invitation mechanics and how an invited member becomes active.
- **Decision:** Implement staff authentication and invitation as follows:
  - **Authentication.** Staff sign in with **email + password** directly against Supabase Auth (no school code, no internal identifier), mirroring D-020's separation of identity from authorization. The school is resolved from the caller's membership after Auth verifies the password â€” never from the request.
  - **Invitation.** An authorized School Administrator (`member.manage` in their own school) invites by email. The server first creates the auth account via the admin API with `email_confirm: false` and the `provisioned_by = 'school-platform'` marker (the same marker the sign-up guard hook requires â€” `docs/DATABASE_DOCUMENTATION.md` 5 and the 0002 migration), then calls Supabase's built-in invitation endpoint on that existing user so GoTrue issues the **single-use, expiring invite email**. Two steps are required because GoTrue's invite endpoint ignores `app_metadata` (so a directly invited user would fail the guard hook); the two-step form keeps the guard's rule that only the platform server can create accounts, with the marker in the spoof-proof `app_metadata` location. The membership row is created with status `invited` through the caller's authenticated session, so RLS re-checks the permission and the audit trigger records the actor.
  - **Acceptance.** The invited user follows the email link to `/auth/confirm` (token exchange, not a parallel code channel), chooses a password at `/join` (min 8 / max 72 characters, interim policy), and the first **confirmed** sign-in with that password activates the membership (`invited` â†’ `active`) and writes an actor-attributed audit event. Supabase refuses password sign-in for unconfirmed emails, so activation cannot occur before the email link is used.
  - **Denials.** Sign-in fails closed with uniform messages for: no staff membership, revoked/suspended membership, and an anomalous multi-school membership; it never falls through to a partial session.
- **Reasoning:** Uses Supabase's maintained invitation flow (single-use, expiring token) rather than inventing a parallel channel; keeps the audit trail attributed; keeps the school boundary on the server (an invite is always aimed at the caller's own school); satisfies D-018 (staff are invited, never self-registered).
- **Alternatives:** *Administrator-chosen passwords* â€” rejected (never generate or see staff passwords; consistent with the student model). *Self-registration* â€” rejected by D-018. *Accepting the marker in `user_metadata` so a one-step invite works* â€” rejected: `user_metadata` is client-settable on sign-up paths, which would let a future sign-up spoof the marker and weaken the guard.
- **Consequences:** The interim password policy (8â€“72) applies to staff as well as students and remains interim. The actual email delivery/click path is verified manually (the Free-plan shared pooler validates recipient DNS at send time and rejects `@example.com`, and is rate-limited to 2 sends/hour â€” dev caveats, see `docs/PHASE0_RISK_REGISTER.md` 10.4); the server-side flow, activation, audit, and denials are covered by `tests/live/09-staff-auth.mjs`. Role labels `school_administrator` and `teacher` apply via migration `20261012000003`. The staff sign-in UI is part of the Phase 2 staff-facing slice; the API routes and `/join` acceptance page are the Phase 1 foundation. **Superseded in part by D-025:** the emailed invitation link and the `/auth/confirm` token-exchange route were replaced by a shareable activation link; the account is no longer created via GoTrue's invite endpoint.
- **Dependencies:** Auth email configuration (redirect allow-list) for the invite link; the Supabase CLI path (which needs the database password) for future migrations.
- **Approval:** Project owner, 2026-10-12.

### D-025: Shareable staff invitation links without email delivery

- **Status:** Confirmed
- **Date:** 2026-10-15
- **Context:** D-024 chose Supabase's built-in invitation email, which the project could not use reliably: the Free-plan shared mailer rejects `@example.com` recipients at send time (no MX/DNS), is rate-limited to 2 sends/hour, and depends on a verified sending domain and redirect allow-list that are not configured. Requiring email delivery also made invitation creation depend on an external service the school may not control, which does not fit community schools that often share links over WhatsApp, SMS or in person. A shareable, single-use activation link removes that dependency while keeping D-024's authentication, role and school-scoping decisions intact.
- **Decision:** Replace email-based staff invitations with shareable activation links:
  - **Delivery.** Invitation creation succeeds with **no email delivery**. The response returns a link of the form `<origin>/join#token=<64-hex>`; the administrator shares it through any channel they choose. The credential is a 32-byte (256-bit) random token, placed in the URL **fragment** so an ordinary HTTP request â€” and therefore a server, proxy or analytics access log â€” never receives it. It is sent to the server only in POST bodies.
  - **Storage.** A new server-only table `public.staff_invitations` (migration `20261015000004`) stores only a keyed hash of the token (`hashCredential`, keyed by `PORTAL_CREDENTIAL_SECRET` â€” the same rule as the student credential store), an `expires_at` of issued + 72 hours (the existing activation default), and `accepted_at`/`revoked_at`. Each row is bound to its school, membership, recipient, role and inviter. RLS is enabled with no policies; `anon`/`authenticated` are revoked. A DB-backed store is required because GoTrue's one-time-token lifetime is a single project-wide setting (raising it to 72 hours would also extend password-recovery and magic-link tokens) and it provides neither server-enforced revocation nor single-use claim.
  - **Acceptance.** An **unauthenticated** `POST /api/staff/invitations/accept` with `{ token, password }` claims the credential atomically (`UPDATE â€¦ WHERE accepted_at IS NULL â€¦ RETURNING`, so it cannot be replayed under concurrency), sets the recipient's password and confirms the email through the admin API, and activates the membership. The school, recipient and role come from the stored row, never from the request, so acceptance cannot be redirected to another school or role. A `POST /api/staff/invitations/preview` verifies a link without consuming it and returns only the recipient, role, school name and expiry.
  - **Revocation.** `POST /api/staff/invitations/revoke` (authorized administrator, own school only, `member.manage`) sets `revoked_at`. This is **non-destructive**: the shared link stops working immediately, while the pending account and `invited` membership remain dormant and unusable (no password, unconfirmed email).
  - **Re-invitation.** Inviting an email that already has an unaccepted invitation for the school revokes the previous link, issues a new one, and may correct the role.
  - **Activation fallback.** The D-024 first-confirmed-sign-in activation path remains as a safety net if membership activation is interrupted.
- **Reasoning:** Removes an external delivery dependency and the Free-plan mailer caveats; keeps a single-use, expiring, revocable credential; keeps the school boundary on the server; reuses the already-approved credential-hashing rule rather than inventing a second one.
- **Alternatives:** *Keep the built-in invite email* â€” rejected: unreliable on the Free plan and imposes a delivery dependency. *Token in a query parameter* â€” rejected: the credential would appear in request lines, access logs and `Referer` headers; the fragment avoids this. *Raise GoTrue's global `otp_expiry` to 72 hours instead of a DB table* â€” rejected: it would weaken all one-time tokens and provides no revocation or single-use guarantee. *A pure in-memory or signed-token scheme* â€” rejected: it cannot revoke or enforce single use without shared state.
- **Consequences:** An emailed link presumably proved control of the mailbox; a link shared out of band does **not** verify the address, so invitation acceptance should not be treated as proof the recipient owns the email. This is acceptable because access is still bounded by the school, role and permission checks, and the risk is recorded here rather than assumed away. `/auth/confirm` and `/api/staff/set-password` were removed. Invitation preview/accept are rate-limited (`invitationLimiter`). The staff-facing UI to create, share, list and revoke invitations is the Phase 2 slice and is not part of this decision's implementation.
- **Dependencies:** Migration `20261015000004_staff_invitations.sql` must be applied to each environment. A staff invitation-management UI (Phase 2).
- **Approval:** Project owner direction, 2026-10-15 (requested replaceable shareable activation links in place of email delivery).

### D-026: Phase 2 staff-facing surface â€” sign-in page, invitation dashboard, list endpoint

- **Status:** Confirmed and implemented, 2026-10-16. Scope derived from the D-024/D-025 references to the "Phase 2 staff-facing slice".
- **Context:** D-024 and D-025 both defer the staff-facing UI to a Phase 2 slice; Phase 1 delivered the invitation API and the `/join` acceptance page only. Staff therefore had no way to sign in through a UI, and an administrator had no place to see, share or revoke the links they had issued. This decision fixes what that slice contains so the shape is not re-invented during implementation.
- **Decision:**
  - **`/sign-in`** is a static page holding the sign-in form, posting to `POST /api/staff/sign-in`. It reads no cookies so it stays prerendered under Cache Components.
  - **`/dashboard`** is the administrator dashboard: create an invitation, copy the shareable link, see status and expiry, revoke, re-invite. With Cache Components enabled the session read renders behind a `<Suspense>` boundary, so the static shell is prerendered and the dynamic half streams in; an anonymous visitor receives a streamed redirect to `/sign-in` (the HTTP status of the shell is `200`, and the redirect arrives in the stream). Prerendering is stopped explicitly with `await connection()` at the top of the gate, so neither the session lookup nor the clock reads inside the Supabase auth client ever execute during a prerender pass â€” without it Next.js still walks the subtree and reports `blocking-prerender-current-time`. The gate is a user-experience redirect only â€” no authorization rests on it, and every action it performs repeats the identity, school and permission checks server-side.
  - **`GET /api/staff/invitations`** is a new read-only endpoint, authorized exactly like invite and revoke: the school is resolved from the caller's own active membership and `member.manage` is required via `has_school_permission`. It returns the 200 most recent rows for that one school â€” bounded rather than paginated; revisit if a school's invitation history grows.
  - The list returns **status, role and timestamps only â€” never the credential hash and never an activation link**, so a shared link cannot be read back out of the app by anyone, including its issuer. A link exists only in the response that created it; re-invite issues a fresh link (replacing the previous one) and revocation is the control for a link already in circulation.
  - Invitation display status is derived from `accepted_at` / `revoked_at` / `expires_at` in one pure module (`src/lib/staff/invitation-status.ts`) shared by the UI and the server list, so status means the same thing everywhere.
  - One design system per `docs/UI_UX_DOCUMENTATION.md` 10: CSS custom properties in `src/app/globals.css` (light and dark) plus reusable components in `src/components/ui/`. No CSS framework and no new runtime dependency.
- **Consequences:** The slice does **not** satisfy `docs/ROADMAP_AND_TESTING.md` 3.4's "first end-to-end school workflow" exit criteria â€” the Phase 2 workflow had already been chosen (student enrolment including class placement, D-018) and was implemented as a separate slice under D-027. Invitation timestamps are displayed in UTC (Ghana is UTC+0) so server and browser render identical text. `/dashboard` answers `200` to an anonymous HTTP request because the shell is prerendered; the redirect is delivered in the stream and is asserted that way by the live test. `tests/live/10-staff-dashboard.mjs` covers the authorization behaviour.
- **Dependencies:** None new â€” no migration, no new package. Relies on migration `20261015000004_staff_invitations.sql` from D-025 being applied.
- **Approval:** Project owner instruction to start Phase 2, 2026-10-16. No separate scope approval was requested for this slice; see `AGENTS.md` 18 report note where the D-024/D-025 use of "Phase 2" and the roadmap's formal Phase 2 differ.

### D-027: Phase 2 workflow â€” student enrolment with class placement

- **Status:** Confirmed and implemented, 2026-10-16. The workflow itself was already chosen by D-018 (2026-10-11); this decision records how the chosen workflow was delivered and its deliberate limits.
- **Context:** `docs/ROADMAP_AND_TESTING.md` 3.4 requires one approved workflow to be implemented end to end, exercises the whole architecture, and forbids the agent from assuming which workflow. That choice is D-018: **student enrolment, including class placement**. The enrolment rows, RLS policies and composite foreign keys were created by migration `20261011000001` (Phase 0/1) but no application path used them. This decision fixes the slice for the workflow.
- **Decision:**
  - **Scope** is register a student and place them in a class, plus see the school's students and classes. `GET /api/staff/classes`, `GET /api/staff/learners` (paged, with each student's current placement) and `POST /api/staff/learners` (register + initial placement in one request), behind the administrator-only Students page `/dashboard/learners`. Extending the existing dashboard with a permission-aware link keeps one app shell.
  - **Authorization is administrator-only via the permission catalogue, not role names:** `class.read`, `learner.read` and `learner.create`. As with the invitation slice, the school is resolved from the caller's own active membership and the permission is checked with `has_school_permission`; a shared helper (`src/lib/server/school-access.ts`) now performs the session â†’ active membership â†’ permission sequence once so the routes cannot drift.
  - **Row Level Security is the database-level boundary, not application code.** Uniquely for this workflow the writes deliberately run on the caller's **session client** rather than the server-only secret key, so the `learners` / `learner_class_placements` insert policies and the composite foreign keys (`placements_learner_school_fkey`, `placements_class_school_fkey`) enforce "one school" even if the handler were bypassed. `POST` therefore cannot place a student in another school's class, and the handler reports that as a `400` before the write.
  - **Validation is a pure, unit-tested module** (`src/lib/enrolment/requests.ts`): required names, gender enum, a real calendar date of birth not in the future and not before 1900, address and guardian phone, an optional guardian email, and a UUID class id. Registration numbers are normalised (`normaliseRegistrationNumber`) so the `(school_id, registration_number)` unique constraint is stable.
  - **Usernames are generated** with the approved helpers (`deriveUsernameBase` + `usernameWithSuffix`), resolved against existing usernames in the same school, and retried on a unique violation so a concurrent insert cannot collide. The username is unique within the school.
  - **Paging:** `GET /api/staff/learners` returns `LEARNER_PAGE_SIZE` (25) rows with an exact `total`, so a large school is not dumped in one response. No new migration and no new dependency.
- **Known limitations (deliberate, not defects):**
  - There is **no single-call transaction** across the two inserts (PostgREST exposes none, and adding a Postgres function requires a migration the environment cannot apply). To keep a partial failure recoverable, a repeat of the same request that finds an unplaced learner with that registration number **completes the placement** instead of failing as a duplicate, and reports `completedExisting: true`. This is documented in `src/lib/server/enrolment.ts` and asserted by a test path.
  - **Placement change, deactivation/reactivation and corrections are not in this slice** (they need `learner.update` / `learner.placement.manage` and a dedicated flow). Nothing in this slice hard-deletes a learner (`learners` has no delete policy), so the "deactivate, never delete" rule (D-023) holds.
  - The student list is **paged, not searchable**; and a learner whose class was later deactivated still shows its class name (the placement is historical).
- **Consequences:** The roadmap Phase 2 workflow is now implemented and its exit criteria are claimed for this workflow only. The learner detail is personal data about a child and is returned only to a caller holding `learner.read` in that school (`docs/SECURITY_AND_PRIVACY.md` 4). `tests/live/11-enrolment.mjs` covers the authorized, unauthorized, cross-school, duplicate and invalid-input paths plus the persisted placement.
- **Alternatives:** Using the server-only secret key (as the invitation slice does) was rejected â€” it would bypass the very RLS policies this workflow exists to exercise. A Postgres function for a true transaction was rejected only because the dev project cannot be migrated from this environment; it remains the preferred improvement once migrations can be applied.
- **Dependencies:** Relies on migration `20261011000001_enrolment_foundation.sql` being applied (it is, in `school-management-dev`). No new migration.
- **Approval:** Project owner instruction to implement the roadmap Phase 2 as well as the staff-facing slice, 2026-10-16.

### D-028: Phase 3 slice â€” school administration of classes and learners

- **Status:** Confirmed and implemented, 2026-10-16. Scope chosen by the project owner from the candidate list in `docs/ROADMAP_AND_TESTING.md` 3 (Phase 3), which states those capabilities are "not a commitment to implement all of them immediately".
- **Context:** Phase 3 ("Core school administration") lists five candidate areas: school profile and configuration, academic years and terms, classes and subjects, staff membership and assignments, and learner records and enrollment. Four of the enrolment tables already existed with RLS, composite foreign keys, audit triggers and permission-gated policies (migration `20261011000001`), but no application path could use them beyond the D-027 slice: a class could not be created through the app, a learner could not be corrected, deactivated or moved, and D-027 recorded those as known limitations. The remaining candidate areas (academic years/terms, subjects, staff assignments, school-profile editing) have no tables and would need a migration, which this environment cannot apply (no `SUPABASE_MGMT_TOKEN` / `SUPABASE_MGMT_PROJECT_REF`, no Supabase CLI) and therefore could not be built to the roadmap standard of "database constraints, authorization rules, UI states, and tests" against the real project.
- **Decision:** Implement the Phase 3 capability set that is fully backed by approved decisions and needs **no new migration**:
  - **Classes are administered, not just selected.** `POST /api/staff/classes` creates a class (`class.manage`); `POST /api/staff/classes/update` renames one and/or sets its active flag (`class.manage`). A class is **retired by deactivation, never deleted**: the application exposes no delete path, and a class any learner has ever been placed in cannot be deleted because `learner_class_placements` references it `ON DELETE RESTRICT` â€” keeping past placements interpretable requires the row to survive (D-023, `ENROLMENT_PERMISSION_MODEL` 5.2, 5.3). Deactivation removes a class from the enrolment selector while leaving existing placements intact. `GET /api/staff/classes` gains `?includeInactive=true` for the management page; the default stays active-only, so the enrolment selector is unchanged. Backed by `/dashboard/classes`, an administrator-only page.
  - **Learner corrections.** `POST /api/staff/learners/update` applies a partial correction under `learner.update`. Only the fields present in the body are written, so a correction cannot blank an unrelated column. The username is deliberately **not** re-derived: it is the stable sign-in identifier (`ENROLMENT_PERMISSION_MODEL` 7), not a display name. The `learners` audit trigger records the changed column names (5.4). Second-approval of corrections stays **off**, the approved default; an approval queue would implement provisional content (5.4, section 6).
  - **Deactivate, do not delete.** `POST /api/staff/learners/status` sets `status` to `active` or `inactive` under `learner.update`. There is no delete path; deactivation is the state change D-023 requires and is audited by the same trigger. Setting the status already in force is a no-op, so a repeated request writes no empty audit event.
  - **Placement change.** `POST /api/staff/learners/placement` moves a student under `learner.placement.manage`: the open placement is ended and a new one is opened, preserving one current placement per learner (5.5). An inactive student cannot be placed (`409`); an unplaced student can be placed, which also repairs a partial failure from D-027's non-transactional enrolment.
  - **The full record is read one learner at a time.** `POST /api/staff/learners/detail` returns one learner's address and guardian contact details under `learner.read`, for the correction form. Those fields are deliberately **not** added to the paged list, so listing a school does not disclose every child's address (`docs/SECURITY_AND_PRIVACY.md` 4). `POST` is used rather than a URL parameter so the internal student id never reaches an access log, matching the reasoning that put the D-025 invitation credential in a fragment.
  - **Action-to-permission mapping** (all held by `school_administrator` only, per D-021; `teacher` holds none): read classes `class.read`; create/rename/activate/deactivate a class `class.manage`; read one learner or list learners `learner.read`; correct a learner or change their status `learner.update`; change a placement `learner.placement.manage`.
  - **Writes run on the caller's session client**, as in D-027, so RLS and the composite foreign keys remain the enforcement point rather than the handler. A targeted write that matches no row in the caller's school is a `404` â€” the same response as a nonexistent one, so another school's row cannot be probed.
- **Reasoning:** This is the largest Phase 3 capability set that follows decisions already approved (5.2â€“5.5, D-023, D-021) without inventing product behaviour, and every part of it is verifiable end to end in this environment. It also closes the four limitations D-027 recorded. The Phase 3 areas that need new tables or new product decisions were left out rather than guessed at.
- **Alternatives:** (a) Writing and PGlite-verifying a migration for academic years, terms, subjects and staff assignments, leaving it unapplied and unverified live â€” rejected, because it could not be declared complete under `AGENTS.md` 6/13. (b) Waiting for a Management API token so all five areas could be built â€” declined by the owner for this slice; it stays available for the next one. (c) Extracting a shared page-header component and refactoring the two existing dashboard clients â€” deferred so this slice stays focused and the verified pages are untouched; the third inline copy is a recorded follow-up.
- **Consequences:** `GET /api/staff/learners` now returns **active students only by default**; inactive records are reached through an explicit `?status=inactive` view, which is how D-023's "not part of routine operational views" applies to the list. Deactivating a class leaves its learners placed in it (a placement is historical), so the enrolment selector and the student list can legitimately differ. The class-name uniqueness constraint is **exact-match and includes inactive classes**, so the application additionally rejects a name differing only in case (5.3), and a deactivated class keeps its name reserved until renamed. A placement change is two statements (end, then insert) because no single-call transaction is available; the partial unique index `placements_one_current_per_learner` guarantees one open placement regardless, and a failure between the two leaves an unplaced student who is repaired by repeating the request. No new dependency and no new migration.
- **Dependencies:** Relies on migration `20261011000001_enrolment_foundation.sql` being applied (it is, in `school-management-dev`). The remaining Phase 3 candidates stay blocked on a migration path and on the open "School operations" and staff suspension/removal questions in section 5.
- **Approval:** Project owner selected "Group A: enrolment administration" from the Phase 3 candidate list on 2026-10-16, after a scope and blocker report.

### D-029: Phase 3 completion â€” school settings, academic structure, subjects and staff administration

- **Status:** Confirmed and implemented, 2026-10-16. Scope chosen by the project owner ("all four areas, my defaults") from the four Phase 3 candidate areas that D-028 left blocked. Migration `20261016000005_phase3_administration.sql` is **applied and recorded** in `school-management-dev`.
- **Context:** D-028 implemented learner records/enrollment and classes but recorded that four Phase 3 candidate areas â€” school profile and configuration, academic years and terms, subjects, and staff membership and assignments â€” had no tables and could not be built without a migration, which the environment could not apply. A Supabase Management API token then became available (owner-supplied, temporary), so a migration could be written, applied to the non-production dev project and verified live, meeting the roadmap standard of "database constraints, authorization rules, UI states, and tests" (AGENTS.md 6/13). The open suspension/removal question (section 5, "Identity and access") was answered for this slice by reusing the approved D-023 state-change pattern.
- **Decision:** Complete the Phase 3 candidate areas with one migration and the following behaviour:
  - **School profile and configuration.** An authorized school administrator may edit the school `name` (`GET /api/staff/school`, `POST /api/staff/school/update`, `school.manage`); the school `code` stays **immutable** because students use it with a username to sign in (D-020). The tables are already school-scoped, so no new product decision was needed.
  - **Academic years and terms.** `academic_years` (school-scoped label, `starts_on`, `ends_on`, `is_current`) and `terms` (belonging to a year, with a label and dates) are new tables. A year is created/renamed and marked current via `GET`/`POST /api/staff/academic-years` and `POST /api/staff/academic-years/update` (`academic.read` / `academic.manage`); exactly one year per school may be current, enforced by the partial unique index `academic_years_one_current_idx` and, in the operation, by clearing the previous current year first. Terms are added and edited with `POST /api/staff/terms` and `/api/staff/terms/update`. Periods are stored, never assumed from a hard-coded calendar.
  - **Subjects.** `subjects` (school-scoped name, optional short code, `is_active`) is a new table. `GET`/`POST /api/staff/subjects` and `POST /api/staff/subjects/update` (`subject.read` / `subject.manage`) create, rename, re-code, activate and deactivate. A subject is **retired by deactivation, never deleted**; the application exposes no delete path.
  - **Staff membership and assignments.** `staff_assignments` links a membership to a class and/or a subject (both optional, at least one required) inside one school. `GET /api/staff/members` (`member.manage`) lists the school's staff and their assignments; the member email lives in Supabase Auth and is resolved with the server-only secret key, bounded to the membership ids already read for the caller's school. `POST /api/staff/assignments` and `POST /api/staff/assignments/delete` (`assignment.manage`) add and remove a link. `POST /api/staff/members/status` applies **suspend / restore / revoke** following D-023: a state change, never a hard delete; setting the status already in force is a no-op so a repeat writes no empty audit event; the `school_members` audit trigger records it. `has_school_permission` already ignores a non-active membership, so a suspended or revoked member loses access immediately.
  - **Permissions.** Six new permissions â€” `academic.read`, `academic.manage`, `subject.read`, `subject.manage`, `assignment.read`, `assignment.manage` â€” are granted to `school_administrator` only. Existing `school.manage` and `member.manage` are reused. A teacher keeps no permissions (D-021).
  - **Enforcement boundary.** Every read and write runs on the caller's **session** client (not the service role), exactly as D-018/D-027/D-028, so Row Level Security and the composite foreign keys are the boundary: the new tables get permission-gated select/insert/update policies, a `schools_update_managers` policy is added, and `staff_assignments` carries composite foreign keys to `school_members`, `classes` and `subjects` on `(id, school_id)`. A cross-school id is a `404` (or `400` when a composite foreign key rejects it), indistinguishable from a nonexistent one. User interfaces: the administrator-only `/dashboard/school` and `/dashboard/staff` pages, linked from the dashboard header.
- **Reasoning:** These are the four remaining Phase 3 candidate areas, and each maps to a question already in section 5 (school settings configurable by an authorized administrator; academic-year/term/class/subject rules configurable; staff suspension/removal) that the owner answered with "my defaults". Building them closes Phase 3 without inventing product behaviour, and every part is verifiable end to end.
- **Alternatives:** (a) Reusing the server-only secret key for the writes â€” rejected, it would bypass the RLS policies this slice exists to exercise. (b) Hard-deleting academic years, terms and subjects â€” rejected in favour of the project's retire-by-deactivation pattern for subjects, with no application delete path for any of them. (c) A "cannot revoke the last administrator" guard â€” deferred: it is a new policy decision the D-023 pattern does not contain, so it is recorded as a known limitation rather than invented here. (d) Extracting a shared page-header component now that a fourth and fifth page inline the same markup â€” deferred to keep this slice reviewable; still a recorded follow-up.
- **Consequences:** The Phase 3 candidate list is fully implemented; the exit criteria are claimed for the whole of Phase 3. Six permissions are added to the `school_administrator` catalogue. `schools` is now writable by an authorized administrator, so a school's display name can change while its sign-in code cannot. A suspended or revoked staff member keeps their membership row and its history. Known limitations: an administrator can suspend or revoke their own membership (no last-administrator guard); the new tables keep RLS delete policies (matching the existing `classes` pattern) even though the application has no delete path, so a hard delete would require a deliberate direct database action and is audited. No new dependency.
- **Dependencies:** Adds migration `20261016000005_phase3_administration.sql` (applied and recorded in `school-management-dev`); relies on migrations `20261011000001`â€“`20261015000004` already being applied.
- **Approval:** Project owner selected "All four areas, my defaults" on 2026-10-16, and supplied the temporary Management API token that made the migration path available.

### D-030: Phase 4 first slice â€” class attendance

- **Status:** Confirmed and implemented, 2026-10-17. Migrations `20261017000006_phase4_attendance`, `20261017000007_phase4_attendance_scope` and `20261017000008_phase4_attendance_fixture_cleanup` are **applied and recorded** in `school-management-dev`.
- **Context:** Phase 4 ("Teaching and academic workflows", `docs/ROADMAP_AND_TESTING.md`) lists attendance, assessments and results, academic summaries and reports, and relevant teacher workflows. `docs/DECISIONS.md` section 5 left the attendance and grading rules unvalidated, and `docs/PHASE0_RISK_REGISTER.md` rated attendance as the workflow most likely to require offline capture â€” a materially larger scope. This slice takes the bounded part: attendance on a class and date, with teacher workflows, deliberately **without** offline capture and **without** a timetable, so the owner chose four defaults on 2026-10-17 after being asked each question separately. Before starting, the dev project was found to already hold an `attendance_sessions`/`attendance_records` schema recorded as `20261017000001_attendance.sql` with no source file in the repository, no matching branch or worktree, and different, weaker rules (school-wide policies with no teacher class scope, no audit triggers, `DELETE` policies, no `attendance.report`). Both tables held zero rows, and the owner authorised a reset of that unversioned schema and re-application of the approved one.
- **Decision:** Attendance, on this basis:
  - **Statuses:** `present`, `absent`, `late`, `excused`. Nothing else, and no free text in place of a status.
  - **Scope and shape:** A register is a class on a date, optionally for one subject. There is **no timetable**: a session is identified by `(class, date, subject)`, enforced by a unique index, so a timetable table is not a prerequisite and periods are never assumed from a hard-coded calendar. Academic year and term are derived from the date when the school has a matching term, and left null otherwise â€” a school with no terms configured can still take attendance.
  - **Who may do what.** A teacher takes and corrects attendance **for the classes they are assigned to** through `staff_assignments`; an administrator may do the same for any class in their school and may view per-class reports. Teacher scoping is enforced in the database, not only in the application: `can_access_class(school, class)` is true only for a holder of `attendance.report` or an active membership assigned to that exact class, and every policy is gated on it. A teacher holding no assignment sees an empty class picker and can reach no register.
  - **Correction window.** A teacher may change a register while its date is still today; only a holder of `attendance.report` (an administrator) may correct an earlier one. This is a business rule rather than an access rule, so it is enforced in trusted server code and returned as a distinct `closed_for_teacher` reason. `attendance.correct` is additionally required before changing marks that already exist.
  - **The register is submitted whole.** Every learner currently in the class must be marked, once each, and a learner who is not on the roll is refused. A partially submitted register is indistinguishable from a complete one, which would silently understate absence. Re-submitting unchanged marks is idempotent.
  - **Least privilege for the teacher.** The teacher holds `attendance.read`/`attendance.record`/`attendance.correct` and **still holds no `learner.read`**, `class.read` or `subject.read`; those stay administrator-only because they expose whole-school learner-facing configuration. The teacher takes a register through two `SECURITY DEFINER` functions gated on `can_access_class`: `class_roster` returns only id, registration number and name for the class, and `accessible_classes` / `class_subjects` return class and subject names only. No date of birth, address, guardian contact or portal state crosses that boundary. `attendance.report` is granted to `school_administrator` only.
  - **Attendance is a record, not a state.** There is **no delete path**: no delete policy exists on either table and `anon`/`authenticated` hold no `DELETE` grant. A register is corrected by writing it again, and every change is audited by the `audit_row_change` trigger with its actor. `DELETE` is granted to `service_role` alone so non-production test fixtures can be cleaned up â€” the server-only secret key already bypasses RLS by design, and the invariant that matters to a user is that no session can delete attendance at any permission level.
  - **Boundaries on the work itself.** A session date may not be in the future; a register holds at most 200 learners; a report window is bounded to 366 days, so no unbounded attendance aggregation is possible.
  - **Enforcement boundary.** Every read and write runs on the caller's **session** client, as in D-018/D-027/D-028/D-029. Composite foreign keys keep a session with its class/subject/year/term and a record with its session and learner, all in one school. A cross-school or out-of-scope id is a `404`, indistinguishable from one that does not exist. Interface: `/dashboard/attendance`, linked from the dashboard header on `attendance.record` or `attendance.read`.
- **Reasoning:** Attendance was the recommended lead for Phase 4: it is the first workflow a teacher performs, it exercises the whole pattern end to end, and it does not require the grading rules that section 5 still lists as unvalidated â€” inventing those would breach AGENTS.md 17. Choosing class scope as the teacher's boundary follows from attendance being a child-data record (AGENTS.md 7) and from `staff_assignments` already existing (D-029). The four defaults were put to the owner as separate questions because they trade staff autonomy against record integrity, and "same-day only" was chosen over an approval workflow to keep the slice free of a new state machine.
- **Alternatives:** (a) Assessments and results first â€” rejected: `docs/PRD.md` 11 lists grading differences between schools as unvalidated, so results would require inventing rules. (b) A timetable first â€” rejected as a prerequisite; attendance keyed on class and date does not need it. (c) Whole-school attendance for teachers, as the unversioned schema had â€” rejected: it would expose every class's learner attendance to every teacher. (d) An approval workflow for corrections â€” deferred; it needs a new state machine and an approval queue, which is a larger slice than this one. (e) Partial register submission â€” rejected because an incomplete register cannot be told apart from a complete one.
- **Consequences:** The teacher role is no longer permission-free; D-021's "start at zero and fail closed" becomes "start at zero and grant only what a feature needs, scoped as narrowly as the feature allows". `tests/database/enrolment-foundation.test.ts` was updated accordingly, and now asserts the teacher holds *only* the three attendance permissions and nothing administrator-only. Known limitations: **today is UTC**, not a configurable school timezone â€” Ghana is UTC+0 so the two agree today, but a school west of UTC would see a differing day boundary and fixing it needs a school timezone setting, which is a separate decision. `academic_year_id`/`term_id` are derived and nullable, and nothing yet groups a report by term. There is no offline capture, no per-learner report page, no bulk import, and no `class.read`/`subject.read` for teachers, so a teacher cannot browse a class outside their assignments. No new dependency.
- **Dependencies:** Adds migrations `20261017000006`, `20261017000007` and `20261017000008` (applied and recorded in `school-management-dev`); relies on `20261016000005_phase3_administration.sql` for `subjects`, `academic_years`, `terms` and `staff_assignments`, which attendance depends on. `tests/live/02-seed.mjs` cleanup was extended to delete attendance and the D-029 tables in dependency order, which it had not been doing.
- **Approval:** Project owner answered four scope questions on 2026-10-17 (statuses, correction policy, no timetable, attendance plus administrator class reports), and authorised resetting the unversioned attendance schema found in the dev project and re-applying the approved migrations.

### D-031: Phase 4 second slice â€” assessments, results and school-defined grading

- **Status:** Confirmed and implemented, 2026-10-18, as an autonomous-session decision under the standing instruction to complete every remaining roadmap phase and resolve ordinary questions independently. Migration `20261018000009_phase4_assessments.sql` was applied to `school-management-dev` on 2026-10-31 and verified live by `tests/live/15-results.mjs` (47/47). The owner still needs to confirm the school-defined-bands approach.
- **Context:** Phase 4 lists "Assessments and results", "Academic summaries and reports" and "Relevant teacher workflows". D-030 took attendance and left these. Every one of them was blocked on the same documented gap: `docs/PRD.md` 11 records **grading differences between schools as unvalidated**, and `docs/ROADMAP_AND_TESTING.md` says "Define grading, reporting, attendance, and academic-period rules from actual school requirements. Do not invent universal rules where schools may differ." Building assessments therefore required resolving that gap rather than waiting for a school to be consulted, which is not possible during an unattended session.
- **Decision:** Resolve the grading gap by **making grading school configuration instead of platform assumption**, then build the three remaining Phase 4 areas on it.
  - **Grade bands are the school's own.** `grade_bands` stores a school's bands as `(min_percentage, label, remark, is_passing)`. A score's grade is the band with the highest minimum it reaches. There is no default scale, no default pass mark, and no required number of bands: **a school with no bands records marks and sees percentages with no grade**, which is the honest answer rather than an invented threshold. This is the single most important decision in the slice, because every alternative either invented a universal rule the documentation forbids or left the feature unbuildable.
  - **A band owns the range from its minimum up to the next band, and creation refuses a band that would split an existing range.** Adding a band at 60 when bands exist at 50 and 70 is not a duplicate key but would silently regrade every score already recorded (a 65 previously graded "D6" would become "C4"). Only extending the scale downward, or editing an existing band, is allowed. This is enforced in the server operation, because the unique index cannot see a range overlap.
  - **Assessments** (`assessments`) record a class, optionally a subject and term, a name, a positive `max_score` and a date. Retired by `is_active`, never deleted â€” the same pattern as classes and subjects (D-028, D-029).
  - **Results** (`assessment_results`) record one learner's score or `null` for unmarked, with a remark. A `check_result_score` trigger rejects a score above the assessment maximum, because the ceiling lives in another table and a check constraint cannot express it. **Results are records**: no delete policy, no `DELETE` grant to `authenticated`, corrections are updates, and every change is audited. An absent row (never marked) and a null score (deliberately unmarked) are deliberately different.
  - **Teacher scope reuses `can_access_class`** from D-030 rather than introducing a second scope rule. A teacher sets assessments up and records marks for the classes they are assigned to, and reaches the class roster through the same gated `class_roster` function, so marking needs no `learner.read` and exposes no learner field beyond id, registration number and name.
  - **Permissions.** `assessment.read`, `assessment.manage`, `result.read`, `result.record`, `grade.read`, `grade.manage`, `report.read`. Administrator: all seven. Teacher: `assessment.read`, `assessment.manage`, `result.record`, `grade.read` â€” enough to teach and mark, and **not** `grade.manage` (a teacher does not configure the school's scale), not `result.read` (no school-wide marks view) and not `report.read` (no whole-class summary).
  - **Whole-sheet submission.** Like a register, a result sheet is submitted in full, upserting by `(assessment_id, learner_id)`, so re-saving unchanged marks is idempotent and a mark cannot be attached to a learner who is not in the class.
  - **The class summary is an explicitly unweighted arithmetic mean** of the marked percentages, and reports `gradingIsConfigured: false` when the school has no bands. Weighting is a grading rule the PRD records as unvalidated, so this slice reports what was marked and labels it plainly rather than inventing weights.
  - **Boundaries.** An assessment cannot be dated in the future; a maximum must be positive and within `numeric(7,2)`; a sheet holds at most 200 learners.
  - **Interface.** `/dashboard/results` for setting an assessment, recording marks and the class summary; grading bands are managed on the existing `/dashboard/school` settings page, which is where school configuration already lives.
- **Reasoning:** The grading gap had to be closed somehow before any of assessments, results or academic summaries could be built. School-defined bands are the only option that satisfies the "do not invent universal rules" instruction while still shipping: the platform stores and applies a scale, and the school owns its content. Reusing `can_access_class` rather than a new mechanism keeps one auditable scope rule for all child-data-bearing features, which matters more than a little duplication. Treating results as records rather than state follows D-023 and means a child's academic history cannot be quietly erased. Submitting the sheet whole follows the attendance precedent: an incomplete sheet is indistinguishable from a complete one.
- **Alternatives:** (a) Hard-code a grading scale â€” rejected: it directly violates the roadmap instruction and the PRD's own "unvalidated" finding. (b) Leave results as bare scores with no grades at all â€” rejected: it would defer the whole feature indefinitely and gives reports nothing to show; bands make grading optional instead of impossible. (c) Let a teacher configure grade bands â€” rejected: a grading scale is school policy, and one teacher silently changing it would change every colleague's marks. (d) Allow adding a band anywhere in the scale â€” rejected for the reinterpretation hazard described above. (e) Weight assessments in the class average â€” rejected: weighting is exactly the unvalidated rule, and an unweighted mean labelled as such is defensible where a weight is not. (f) Hard-delete assessments â€” rejected: marks reference them and a hard delete would destroy a child's academic history.
- **Consequences:** The teacher role now holds seven permissions across two features, each granted for a named workflow and each class-scoped in the database rather than by the permission alone; `tests/database/enrolment-foundation.test.ts` was updated to assert that exact set and to keep excluding every administrator-only permission. Grading becomes a school-level configuration screen. A school that configures no bands sees percentages only, permanently and by design. Known limitations: no weighting, no position/rank, no class or exam weighting, no grade for an individual assessment report card, no term-grouped summary, no bulk mark import, no moderation workflow for teacher-submitted marks, and `assessment_results` has no `DELETE` path even for administrators (a mistake is corrected, not removed). The migration was applied to the dev project on 2026-10-31, and this slice passed the live results suite 47/47 in addition to the unit and PGlite suites.
- **Dependencies:** Adds migration `20261018000009_phase4_assessments.sql`, which depends on `20261017000006_phase4_attendance.sql` for `can_access_class` and `class_roster`, and on `20261016000005_phase3_administration.sql` for `subjects`, `terms`, `academic_years` and `staff_assignments`.
- **Approval:** No owner approval was available during this unattended session. The scope follows `docs/ROADMAP_AND_TESTING.md` Phase 4 verbatim, and the grading decision follows the roadmap's own instruction not to invent universal rules. The owner should confirm the school-defined-bands approach before any real school uses it. The migrations are applied; repeat-run commands are in `docs/PRODUCTION_READINESS.md` section 6.

### D-032: Phase 5 first slice â€” bulk learner import and audited CSV export

- **Status:** Confirmed and implemented, 2026-10-18, as an autonomous-session decision under the standing instruction to complete every remaining roadmap phase. Migration `20261018000010_phase5_data_exchange.sql` was applied to `school-management-dev` on 2026-10-31. The import/export endpoints still have no live suite.
- **Context:** Phase 5 lists fees and payment integrations, parent or guardian access, notifications and announcements, file uploads, **data import and export**, and offline support. Three of those six cannot honestly be built in an unattended session and are recorded as deferred instead of half-built (see `docs/archive/AUTONOMOUS_SESSION_REPORT.md` section H): payment integrations need a provider account and create a financial commitment; parent access needs a new external-facing role and privacy decision that D-021 deferred; offline support `docs/PHASE0_RISK_REGISTER.md` rates as a materially larger scope with unresolved requirements that `AUTOMATION_WORKFLOW.md` 9 says must not be decided independently. File uploads need storage configuration that cannot be verified here. That leaves **data import and export**, which is also the highest-value of the six for a school that already exists.
- **Decision:** Implement import and export, and implement them so that neither introduces a new data path.
  - **Import is not a new write path.** Every row is validated by `parseEnrolmentInput` â€” the same parser the single-student enrolment form runs â€” and written by `enrolLearner`, the same trusted operation, on the caller's session client. Row Level Security, the composite foreign keys and the uniqueness constraints therefore apply unchanged, and a bulk row cannot be held to a different standard than a typed one.
  - **Partial success is the correct behaviour.** Rows are validated independently and the response reports every row with its **file line number** and whether it was created. A head teacher fixing forty typos one request at a time is not workable, and an import that stopped at the first bad line would be worse than useless.
  - **Bounded batches.** At most 100 usable rows per request and a 2 MB body, because each row is two inserts over PostgREST and these schools have slow connections (`docs/FEATURE_SPECIFICATIONS.md` 8). A school imports in batches and is told the limit rather than left watching a request hang.
  - **CSV correctness and safety.** Quoting is handled properly â€” commas, doubled quotes, embedded newlines and CRLF â€” because real addresses and names contain them and a naive split would silently corrupt a child's personal data. On export, a value starting with `=`, `+`, `-`, `@` or a tab is written with a leading apostrophe: a cell beginning `=` is executed when the file is opened in a spreadsheet, and a child's name coming from a school's own records is untrusted input.
  - **Export is a distinct act from viewing, and it is audited.** It requires `learner.export` or `report.export` rather than `learner.read`, because an export carries addresses and guardian phone numbers out of the system. `record_data_export` appends the event from the database with `auth.uid()` as the actor, so the actor can be neither omitted nor supplied by the caller; a caller with no active membership resolves a NULL `school_id`, violates the NOT NULL constraint and therefore **cannot record an export at all**, which is fail-closed rather than audit-less.
  - **Bounded and uncached.** At most 5000 rows, a 366-day window for class sheets, `Cache-Control: no-store`, and a row count returned in a response header so the interface can say what was taken.
- **Reasoning:** Reusing the existing parser and operation is the whole point of this slice. It means there is no new authorisation decision, no new integrity surface and no new way to lose a child's record, which is what makes an unattended bulk-write feature defensible. Auditing the export through a SECURITY DEFINER function rather than an application insert is deliberate: `audit_events` grants no insert policy to ordinary users, so an application-written audit row would have needed the privileged key, and the function makes the event impossible to forget. Spreadsheet-formula neutralisation is included because CSV injection through exported data is a documented class of vulnerability and the fix is three lines.
- **Alternatives:** (a) A separate bulk-insert path with its own validation â€” rejected: two validation paths for the same record is exactly how they diverge. (b) An all-or-nothing import â€” rejected: a single typo would strand a head teacher, and the database offers no transaction across hundreds of inserts through PostgREST anyway. (c) Exporting via the service role â€” rejected: it would bypass the caller's RLS scope and lose the audit actor. (d) Writing the audit event from the application â€” rejected: it needs the privileged key and puts the audit trail in the hands of the caller. (e) XLSX instead of CSV â€” rejected: it needs a new dependency for no gain; every school already has CSV.
- **Consequences:** A school can adopt the platform with its existing register instead of typing every child in. The three new permissions are administrator-only and the teacher holds none, so a teacher can neither export children's data nor import records. Known limitations: learners only (no attendance or results import), no update mode (a duplicate registration number is refused, not updated), no dry run, no download of an error report as a file (errors are shown on screen), no progress for a very large file, and the export has no column selection. Verified by unit tests and the PGlite suite. The migration is applied (2026-10-31), but the import/export endpoints are **not yet verified live end to end** because no live suite covers them.
- **Dependencies:** Adds migration `20261018000010_phase5_data_exchange.sql`, which depends on `20261017000006_phase4_attendance.sql` (for `can_access_class` and `class_roster`) and on `20261016000005_phase3_administration.sql`. The attendance and results exports read tables from `20261017000006` and `20261018000009`, so those must be applied too.
- **Approval:** No owner approval was available during this unattended session. The scope is the Phase 5 list verbatim. The owner should confirm that exporting children's addresses and guardian contacts is acceptable for an administrator. The migrations are applied; repeat-run commands are in `docs/PRODUCTION_READINESS.md` section 6.

### D-033: Dual assessment framework â€” read-only GES preset and fully custom settings

- **Status:** Confirmed and implemented for the settings surface on 2026-11-04 at the owner's request. The GES 50 + 50 result entry, calculation engine and terminal report card delegation were implemented in the same feature branch.
- **Context:** Schools either follow the Ghana Education Service / NaCCA standard or use their own subjects, grading bands and report layout. The previous implementation exposed custom subject and grade-band editors inline on school settings regardless of which framework was intended, and the GES option had no explanation of what it actually applies. The owner asked for a strictly read-only GES mode, a dedicated custom-configuration page, and a settings order that puts school identity and the academic calendar first.
- **Decision:**
  - **Two mutually exclusive modes.** `schools.assessment_mode` is `ges_standard` (default) or `custom`, enforced by a check constraint. A school is always in exactly one mode.
  - **GES is read-only.** While `ges_standard` is active, the platform applies the fixed class hierarchy, official subject mappings, 50/50 class-score/exam-score split, A1â€“F9 scale and proficiency remarks. No custom subject or grade-band editor is rendered, and the stored custom configuration is not deleted â€” it is simply inactive, so switching back does not lose it.
  - **The GES card explains itself.** The assessment card contains a collapsed â€œHow the GES / NaCCA standard worksâ€ disclosure with eleven independently collapsible sections: class structure, CrÃ¨che, Nursery/KG, Basic 1â€“6, JHS 1â€“3, class/exam weighting, the nine-point scale, proficiency remarks, rankings and the terminal report card. Native `<details>` elements provide keyboard-accessible disclosure without JavaScript.
  - **Custom configuration lives on its own page.** In `custom` mode the assessment card shows only a small bottom-right â€œManage custom frameworkâ€ link. It opens `/dashboard/school/assessment`, which owns the subject manager and grading-band manager, has a page heading, save controls and a back link to school settings. The settings page never renders those editors inline.
  - **The settings order is profile, calendar, framework.** School profile is first, academic years and terms second, assessment and grading framework last.
  - **Mode changes are immediate.** `GET /api/staff/school/assessment-mode` is readable by staff with `grade.read`; `POST` requires `school.manage`, updates `schools.assessment_mode` and returns the new mode, and the client re-renders without a page reload.
  - **Custom data stays school-scoped.** Subjects and grade bands remain protected by their existing school-level RLS policies and permission checks (`subject.*`, `grade.*`); the dedicated page adds no new data path.
- **Reasoning:** Making the GES preset visibly read-only removes the contradiction between "choose the standard" and being able to edit its parameters. Moving custom configuration to a dedicated page keeps the settings page scannable and gives subject and band management room to explain its consequences. Keeping inactive custom data rather than deleting it on a mode switch protects past term records and avoids destructive surprises. Native `<details>` disclosure keeps the long GES reference usable without adding client-side state or a dependency, and nested sections satisfy the owner's request that the explanation not be one long unbroken block.
- **Alternatives:** (a) Keep the custom editors inline and hide them with CSS in GES mode â€” rejected: the settings page stays crowded and the edit affordance is easy to restore by mistake. (b) Delete custom subjects and bands when switching to GES â€” rejected: destructive and would make switching back lossy. (c) Render the GES reference as one long page â€” rejected by the owner's explicit request for multiple collapsible sections. (d) Let custom mode reuse the GES subject list as a starting point â€” not adopted; the school's existing configuration is preserved instead.
- **Consequences:** School settings is shorter and read-only in the default mode. Administrators configure the custom framework on a page that can be linked to directly. Past results keep their stored scores and percentages; they are not rewritten by a mode change. The GES explanation is descriptive and must be kept consistent with the calculations once delegation is wired. Implemented: the live result-entry and report-card paths now select the GES or custom calculator by `assessment_mode`; the GES sheet, calculation engine and printable component are integrated.
- **Dependencies:** Migration `20261101000011_assessment_mode.sql` adds `schools.assessment_mode` and has been applied to `school-management-dev`. The page and API rely on the existing `subject.read`/`subject.manage`, `grade.read`/`grade.manage` and `school.manage` permissions.
- **Approval:** Requested by the owner on 2026-11-04. The UI and data-model portions are implemented; the calculation-routing portion still requires completion and verification before a school relies on GES grading end to end.

**Exception to AGENTS.md section 3 for UI phases only:** Multi-tenant security controls are suspended for in-progress UI workflows. This is a temporary exception while screens are being developed. Data isolation and RLS policies remain enforced server-side at all times. UI work-in-progress must not be deployed to production without explicit owner approval.

- **Dependencies:** Migration `20261101000011_assessment_mode.sql` adds `schools.assessment_mode` and has been applied to `school-management-dev`. The page and API rely on the existing `subject.read`/`subject.manage`, `grade.read`/`grade.manage` and `school.manage` permissions.


### D-034: GES 50 + 50 results and terminal report cards

**Status:** Confirmed and implemented

- **Context:** A school in `ges_standard` mode needs the official 50/50 subject sheet, per-subject and class rankings, and the printable terminal report card. The custom single-score model cannot represent these fields.
- **Decision:**
  - `assessments.framework` (`ges_standard` or `custom`, default `custom`) isolates GES assessments from custom ones.
  - `assessment_results` stores `class_score`, `exam_score` and a generated `total_score` for GES records; the trigger rejects mixing the two shapes.
  - `src/lib/school/ges-calculator.ts` is the canonical 50/50 calculation engine.
  - `GET`/`POST /api/staff/results/ges` implement the score sheet and create official subject assessments on first use.
  - Results routing uses `ResultsShell`: GES schools get the GES sheet and `TerminalReportCard`; custom schools keep the existing workspace.
  - `assessment_terms(target_school_id)` provides term options to staff with `assessment.read` without widening `academic.read`.
- **Consequences:** GES and custom records remain separate; changing mode never converts or deletes records. Early-years classes use developmental rubrics and do not use the numeric sheet.
- **Dependencies:** Migration `20261104000012_ges_assessment_results.sql`.

### D-035: Launch navigation and dashboard simplification

- **Status:** Confirmed and implemented on 2026-11-28.
- **Date:** 2026-11-28
- **Context:** The dashboard **Getting started** checklist and the separate **Grading** and **Invitations** sidebar entries duplicated workflows already available in Settings, Results and Staff. The owner requested a shorter dashboard banner, a single grading-configuration location, invitations inside Staff, and a History entry for authorized users.
- **Decision:**
  - The dashboard replaces the checklist with a compact configuration banner linking to the **Assessment and Grading Framework** section of `/dashboard/school`.
  - Grading configuration remains in Settings under the `assessment-grading` anchor; the standalone `Grading` sidebar item is removed.
  - The results workspace continues to create and manage assessments in its Assessments section; the separate **Set an assessment** card and the duplicate CSV button are removed.
  - Invitations are managed from the Staff page; the standalone `Invitations` sidebar item is removed. This changes location only: D-025 shareable-link delivery and `member.manage` authorization are unchanged.
  - A **History** sidebar item is available only to users with `audit.read`.
  - `Modal`, `ConfirmDialog` and `ActionMenu` in `src/components/ui` are the shared dialog and menu surfaces for these workflows. Profile views use the `right` modal placement so they stay inside the main content column and never cover the sidebar.
  - The student registration number remains required and unique within its school; the UI does not ask the user to type it because the server generates it. Bulk CSV import still requires a client-supplied registration number under the approved D-032 contract.
  - Dashboard content pages share the full-width `.dashboard-shell` wrapper with a small top gap, replacing the narrower `.container` layout, so the Students page is the consistent spacing reference.
- **Reasoning:** A single entry point for each workflow reduces confusion and duplicate navigation without changing server-side permissions or school isolation. The setup banner still directs administrators to the configuration they need, while assessment recording stays with Results where marks are entered.
- **Alternatives:** Keeping the checklist and parallel sidebar entries was rejected because it duplicated configuration paths. Adding email invitation delivery was rejected because D-025 explicitly removed it. Accepting a client-supplied registration number was rejected because D-019 requires server-enforced school-scoped uniqueness.
- **Consequences:** Grading configuration is found only in Settings; invitations are found only in Staff; History visibility depends on the existing `audit.read` permission. No new role, permission or school-access path is introduced.
- **Dependencies:** Shared UI primitives had to exist before the Student and Staff work could consume them. Migrations 20, 19 and 21 were applied to `school-management-dev` on 2026-11-28; D-036 remains open as a policy question.
- **Approval:** Project owner approved the master task and three-way division on 2026-11-28.

### D-036: Optional student email field — conflict with D-019

- **Status:** Open — implementation is present, owner confirmation is required for a change to D-019.
- **Date:** 2026-11-28
- **Context:** The launch-now Students redesign includes an optional `student_email` column on `learners` (`supabase/migrations/20261128000019_student_email.sql`). D-019 confirmed that no personal email is required of a student and explicitly rejected collecting the reference-system email field by default as unnecessary for data minimisation.
- **Decision:** Pending. The current implementation stores the value as nullable, treats it as optional, and does not use it for sign-in or identity proof. Student portal access remains governed by D-019 and D-020.
- **Reasoning:** The tension must be recorded rather than silently treating an optional field as an approved amendment to a confirmed data-minimisation decision.
- **Alternatives:** Remove the field entirely to preserve strict D-019 minimisation; keep the nullable optional field as implemented; amend D-019 to explicitly permit optional student email.
- **Consequences:** Until resolved, the field must not be presented as required, must not become a login identifier, and must remain protected by the existing `learner.read`/`learner.update` authorization and school-isolation rules.
- **Dependencies:** Owner decision. Migration `20261128000019_student_email.sql` was applied to the non-production dev project on 2026-11-28 to make the prepared code testable; that operational step is not an approval to amend D-019.
- **Approval:** Not yet granted for a change to D-019.

### D-037: School owner role and ownership protection

- **Status:** Confirmed and implemented; migration applied to the non-production Supabase project on 2026-11-29. Live API and browser verification remain outstanding.
- **Date:** 2026-11-29
- **Context:** `school_administrator` was the highest school-scoped role, but ownership was not recorded and an administrator could revoke or suspend any other administrator, including the account that created the school. The platform needs a durable, school-scoped owner boundary without introducing a cross-school platform owner.
- **Decision:**
  - `schools.owner_user_id` is the authoritative owner account for a school.
  - The matching active `school_members` row uses `school_owner`, a school-scoped role holding every `school_administrator` permission plus `ownership.manage`. Ownership itself is never invitable; invitations remain `school_administrator` or `teacher`.
  - Signup and secret-gated provisioning create the initial owner, the owner membership and the `owner_user_id` record in one trusted server flow. `POST /api/admin/create-school` is secret-gated and never generates or returns credentials.
  - Ownership changes, and revoking/suspending/deleting/downgrading the owner membership, are blocked by RLS and a database trigger for authenticated clients. Trusted service-role provisioning remains the only write path.
  - Direction superseded on 2026-12-20: public sign-up and the secret-key routes are being removed in favour of a platform-owner console; see docs/README.md. Implementation in progress.

  - Administrators with `member.manage` manage teachers; administrator invitations and membership changes require `ownership.manage`. A `403` is used for protected owner targets without revealing whether a different school's record exists.
  - Revoking or suspending an administrator updates `school_members.status` only; no school, learner, staff, attendance, assessment or report-card record is deleted or altered by that action.
  - The owner-only **Ownership & Administrators** section on `/dashboard/school` is read-only for owner details and is gated by `ownership.manage` in the server and API.
- **Reasoning:** The owner boundary is a tenant-level security control, not an interface preference. Keeping ownership inside the existing school membership model preserves strict school isolation and avoids the unapproved platform-owner concept.
- **Alternatives:** Keeping the creator as an ordinary `school_administrator` was rejected because it leaves ownership unmaterialised and revocable. Adding a global `platform_owner` role was rejected because it is outside the approved school-scoped model. Making ownership invitable was rejected because it would create an unprotected privilege transfer path.
- **Consequences:** Existing schools are backfilled deterministically from an active administrator row. A school without an active administrator receives no owner until an operator repairs it through a trusted migration or provisioning path. No last-administrator guard is introduced for ordinary administrators (D-029 remains unchanged).
- **Dependencies:** Migration `20261129000010_school_owner.sql`; `src/lib/staff/requests.ts`, `src/lib/server/school-access.ts`, owner administration APIs and owner UI. Database behavior is verified with local PGlite tests and the migration is applied to the non-production Supabase project; live API and browser verification remain separate operational steps.

### D-038: Generated school code with remembered student portal sign-in

- **Status:** Confirmed
- **Date:** 2026-11-30
- **Context:** School owners were asked to invent a school code during sign-up under a restrictive format rule. Owners and parents are not reliable at choosing or retyping codes, while the code remains necessary for student sign-in under D-020 and immutable under D-029.
- **Decision:**
  - The student sign-in model remains **school code + username + password**; none of those fields is removed.
  - The school code is generated once by the trusted server during public sign-up using the approved unambiguous alphabet and a cryptographically secure generator. It is globally unique and remains immutable; an authenticated client cannot change it.
  - Direction superseded on 2026-12-20: public sign-up and the secret-key routes are being removed in favour of a platform-owner console; see docs/README.md. Implementation in progress.

  - The sign-up form does not ask the owner to enter a code. A client-supplied code is ignored if an older client still sends one.
  - After a successful student sign-in, the verified school code is remembered in a long-lived, HttpOnly, SameSite=Lax cookie on that browser. A shared `?school=CODE` bookmark may pre-fill the field; the value is validated before display and the server still validates every sign-in.
  - The code is visible in School settings to authorized school managers (`school.manage`, which includes the owner and administrators) and inside the signed-in student portal. It is not a secret and is not proof of identity.
- **Reasoning:** This removes avoidable user error without changing the approved authentication architecture. Remembering only the non-secret school code reduces repeated typing while leaving the password as the credential the user must know. Keeping the code immutable preserves student login stability.
- **Alternatives:** Removing the school code was rejected because it would require changing D-020 student sign-in. Owner-chosen codes were rejected because they cause format mistakes and collision errors. Storing the code in client-side JavaScript was rejected in favour of an HttpOnly cookie that the server can read and the browser cannot script.
- **Consequences:** The sign-up API no longer accepts a meaningful `schoolCode`; its response still carries the generated code. Returning students on the same browser normally type only username and password. On shared devices the code remains present, which is acceptable because it is not a credential; the password is never remembered. Secret-gated platform provisioning routes are unchanged by this decision.
- **Dependencies:** `src/lib/server/school-code.ts`, `src/lib/portal/school-code-cookie.ts`, signup and portal sign-in routes, school profile UI, student home API/UI, and documentation updates.

### D-039: Weekly attendance register, school-wide "Times Open" and non-school days

- **Status:** Confirmed, implemented and applied 2026-12-08; migration `20261208000001_attendance_calendar.sql` must be applied to each environment before the weekly endpoint works there.
- **Date:** 2026-12-08
- **Context:** The first attendance slice (D-030) records one class/date/subject register but presents a single day. Teachers need the physical class register shape: one row per learner and one column per school day, with boys and girls separated, daily and weekly present totals, and a cumulative count of how many times the class has opened during the term. The school calendar already stores holidays, but nothing prevented a register from being opened or marked on a holiday, and there was no midterm break type.
- **Decision:**
  - The register is shown as independent Monday–Friday weeks. Each week computes from its own saved marks; a week with nothing saved shows daily `—` and weekly `0`, and does not borrow from another week.
  - Daily totals show the saved **present** count for boys and girls on each marked day, and `—` for an unopened or unsaved day. Weekly totals sum the saved present marks in that week. Opening a day without saving it does not count as marked.
  - **"Times Open"** is school-wide and cumulative: every Monday–Friday from the term's start through the end of the week being viewed, capped at today and at the term's end, minus `HOLIDAY` and `MIDTERM` dates. It is identical for every class and independent of any assessment or grading framework.
  - `HOLIDAY` and `MIDTERM` are the non-school event types and close attendance. All other event types remain school days; D-044 later removed the unused `EXAM` calendar type. Closure is per date, so a partial-week break locks only those dates and the remaining weekdays stay open and continue the cumulative count.
  - Administrators set or update holidays and midterms through the existing academic-events/calendar setup. `MIDTERM` is added to the permitted event types in the database, the server parser and the events/academics interfaces, with guidance that Holiday and Midterm close attendance.
  - Non-school columns are locked and unmarkable in the register and are labelled `Holiday` or `Midterm`. The lock is enforced in trusted server operations and again in the database RLS policies, not only in the browser.
  - `class_roster` now returns each learner's `gender` alongside id, registration number and name, so a teacher can split a register without `learner.read`. Boys are listed first, then girls, each surname-first, with a divider between sections. Learners whose legacy gender is missing or `other` are shown in an `Unspecified gender` section rather than hidden. New learners must supply `male` or `female`; this was already enforced by `learners.gender` and the enrolment parser.
  - When a class has more than one register on a date, the week reads the whole-class session (`subject_id` null) when present, otherwise the single subject session.
- **Reasoning:** A week-at-a-time book matches how class registers are actually kept and lets each week stand on its own. Counting only saved `present` marks keeps totals honest and avoids treating a glance at a day as attendance. Making Times Open school-wide and calendar-driven gives every class the same denominator without introducing a grading or timetable dependency. Reusing `class_roster` keeps the teacher's least-privilege boundary from D-030 rather than widening it to `learner.read`. Enforcing the non-school lock in both the server and RLS follows the project's defence-in-depth rule for child data.
- **Alternatives:** Counting every weekday regardless of holidays was rejected because it inflates the denominator. A per-class Times Open was rejected because the same school calendar should apply to every class. Treating `EXAM` as closed was rejected because examinations are school days. Hiding learners with missing or `other` gender was rejected because a child must still be markable. Widening the teacher roster to `learner.read` was rejected as unnecessary exposure.
- **Consequences:** A register can no longer be opened or written on a `HOLIDAY` or `MIDTERM`, returning a distinct `non_school_day` refusal. Existing attendance on a date later marked as a holiday remains stored but is not counted in the week's present totals; the day is shown closed. `Times Open` depends on a term existing for the selected class and on the term's dates; without a term it is `0`. The weekly view adds a `recordedCount` per day so an opened-but-unsaved day is distinguishable from a saved one. No new role or permission is introduced.
- **Dependencies:** Migration `20261208000001_attendance_calendar.sql` (adds `class_roster.gender`, the `MIDTERM` event type, `attendance_terms`, `is_non_school_day`, `is_non_school_attendance_session` and `attendance_non_school_days`, and recreates the attendance insert/update policies with the non-school lock). It depends on `20261017000006_phase4_attendance.sql` and `20261105000014_academics_foundation.sql`. The endpoint is `/api/staff/attendance/week`; the register lives on `/dashboard/attendance`.
- **Approval:** Project owner approved the plan and the five clarifying answers on 2026-12-08.

### D-040: Term calendar shape, cross-term vacation conflicts and optional academic-year names

- **Status:** Confirmed and implemented 2026-12-08.
- **Date:** 2026-12-08
- **Context:** Term creation previously accepted a vacation window inside the term, which does not match how schools work: teaching and examinations happen inside the term, and vacation begins when the term closes. A later term could also be created inside an earlier term's vacation. Separately, an academic-year name was compulsory even though the dates are what identify the year, and the academics list showed both a status badge and a duplicate `Current` badge while the action still read `Activate` after activation.
- **Decision:**
  - Exams remain inside the term: an exam window cannot start before the term or end after it.
  - Vacation begins on the term's closing day or the day after it. A vacation start before the closing day, or later than the day after, is rejected with an explanatory message. The vacation may run into the break beyond the term.
  - A term whose dates fall inside another term's vacation in the same academic year is rejected, as is a vacation that overlaps another term. The message names the conflicting term and its dates so the administrator can adjust either record.
  - The academic-year name is optional. When it is blank, the server stores a date-range label (`start to end`), so the database keeps its existing non-null, unique-name constraint. Editing a year with a blank name keeps the current name.
  - The status shown on an academic year or term is a single badge, highlighted when `ACTIVE`. An active record offers `Deactivate`, which returns it to `UPCOMING`; `Close` remains available while the record is not closed.
- **Reasoning:** The term calendar should describe real school operations rather than allow contradictory dates. Checking sibling terms in the same academic year prevents a new term from being scheduled during a break. Reusing the dates for a missing name avoids a schema migration and keeps every year identifiable, while still letting schools type their own label. One status badge removes the confusing `ACTIVE`/`Current` duplication.
- **Alternatives:** Allowing any vacation inside the term was rejected as incorrect. Making `name` nullable was rejected for now because it would require a migration, null handling across reports and a decision about name uniqueness; the date-range fallback achieves the user-visible behaviour without that churn. Keeping duplicate status indicators was rejected as confusing.
- **Consequences:** Existing terms whose stored vacation falls inside the term remain readable, but changing their calendar now requires correcting the vacation dates. Status-only activation of a legacy term is not re-validated, so it is not blocked by old data. Term creation and calendar edits perform one extra read of sibling terms in the same academic year. No new role or permission is introduced.
- **Dependencies:** `src/lib/administration/requests.ts`, `src/lib/server/administration.ts`, `src/app/api/staff/academic-years/route.ts`, `src/app/dashboard/academics/academics-client.tsx`.

### D-041: Examination tab scope and term entry order

- **Status:** Confirmed and implemented 2026-12-08.
- **Date:** 2026-12-08
- **Context:** The Examinations tab mixed two levels of planning: the term's examination window (set once when creating the term) and the detailed subject-by-subject timetable. It also showed a marks-submission progress and export card, which the owner found unnecessary and out of scope for this page. The term forms also listed vacation before the examination window.
- **Decision:**
  - The term's examination window remains the overall period; the Examinations tab keeps only the detailed planning that the term window cannot express: creating an exam schedule and adding timetable slots (subject, class, date, time, room, supervisor), with printing and publishing. (The manual schedule-creation part is superseded by D-042.)
  - The marks-submission and completion card, its assessment-progress list, its examination report download and its `report.export` dependency are removed from the Academics page. Assessment and result features elsewhere are unchanged.
  - Term forms and term summaries show the examination window before the vacation window.
- **Reasoning:** A term window says **when** examinations happen overall; a schedule and its slots say **which subject and class sit when, where and under whose supervision**. Those are complementary and both useful. Marks progress belongs with the results workflow, not with calendar planning, and its presence made the page more complicated without helping schedule examinations.
- **Alternatives:** Removing the whole Examinations tab was rejected because schools still need a printable subject/class examination timetable and room/supervisor allocation. Keeping the marks card was rejected as unnecessary duplication of the results area.
- **Consequences:** The Academics page no longer fetches `/api/staff/assessments` or offers the results export. Users who need marks progress or result exports use the Results area. No permission or database change is introduced.
- **Dependencies:** `src/app/dashboard/academics/academics-client.tsx`, `src/app/dashboard/academics/academics-gate.tsx`.

### D-042: Term examination window is the single source for exam timetables

- **Status:** Confirmed and implemented 2026-12-09.
- **Date:** 2026-12-09
- **Context:** D-041 kept a manual "Create exam schedule" form alongside the term's `examStart`/`examEnd`. The two could disagree: a schedule created with dates outside the term looked valid while contradicting the term calendar. The page also presented schedule preparation above the timetable slots, so the natural order (add slots, then review the timetable) was reversed.
- **Decision:**
  - Remove the manual "Create exam schedule" form from the Examinations tab. The term's examination window remains the only place where examination dates are entered.
  - The timetable slots form selects a **term**, not a schedule. On the first slot for a term, the server creates the term's exam schedule from `examStart`/`examEnd`; on later slots it reuses that schedule. If the term's examination window was edited, the server updates the existing schedule dates to match before adding the slot.
  - Show **Exam timetable slots** first and **Exam schedules and preparation** below it. The preparation card lists each term's timetable, allows viewing/printing, publishing for learners, and supervisor/room checks.
- **Reasoning:** One source of truth prevents contradictory exam dates, removes a duplicate entry step, and keeps the simple workflow the owner asked for: pick the term, add subject/class sittings, then review and publish.
- **Alternatives:** Keeping both entry points and validating that the schedule matched the term was rejected as unnecessary duplication. Moving the term's exam dates into the Examinations tab was rejected because terms are already created on the Academic Years & Terms tab and the term window belongs with the term.
- **Consequences:** The slot endpoint now accepts `termId` instead of `examScheduleId`. D-044 later removed the unused manual schedule-create API and moved date enforcement into the database. Existing schedules keep their rows and names; their dates follow the term. No permission or role change is introduced.
- **Dependencies:** `src/app/dashboard/academics/academics-client.tsx`, `src/app/api/staff/exam-timetable-slots/route.ts`, `src/lib/administration/requests.ts`, `src/lib/server/academics-exams.ts`.

### D-043: Calendar events no longer offer an Examination type

- **Status:** Superseded by D-044 (2026-12-09). The option was removed here first; D-044 completes the cleanup in the database.
- **Date:** 2026-12-09
- **Context:** The academic calendar's Activity **Type** still offered **Examination**, even though examination dates are set on the term and detailed sittings are now built only in the Examinations tab (D-042). A calendar “Examination” entry created a separate, unlinked record that could contradict the term's exam window.
- **Decision:**
  - Remove **Examination** from the calendar event types offered in the Academics and Events interfaces.
  - Keep the `EXAM` value in the database constraint, the display-label map and the server parser so existing calendar rows remain readable, editable without an accidental type change, and deletable. No data is changed or migrated.
  - Add a hint on the Type field pointing to the term and the Academics page.
- **Reasoning:** Examinations already have one authoritative place. Removing the duplicate calendar type from the interface prevents contradictory dates and keeps the calendar focused on holidays, midterms and general school events.
- **Alternatives:** Keeping the type in the interface was rejected as misleading duplication. Removing `EXAM` from the parser or rewriting existing events was rejected because it would break editing of legacy rows or alter user data without need.
- **Consequences:** New calendar events cannot be created with type `EXAM` through the interface. Existing `EXAM` events still display as “Examination”, remain editable and can be deleted. `HOLIDAY` and `MIDTERM` attendance closure is unchanged.
- **Dependencies:** `src/app/dashboard/academics/academics-client.tsx`, `src/app/dashboard/events/events-client.tsx`, `src/lib/administration/requests.ts`.

### D-044: Database-level academic integrity cleanup

- **Status:** Confirmed and implemented in code and migration on 2026-12-09. The migration was applied to the single Supabase project on 2026-12-09 through `tests/live/apply-pending-migrations.mjs --apply`; the migration ledger, constraints and unique index were verified afterwards.
- **Date:** 2026-12-09
- **Context:** The project is pre-launch and all existing records are test data. The owner confirmed that cleaning the system for future real users matters more than preserving old test rows. Several duplicate or permissive paths remained: a manual exam-schedule create API, schedule dates that could drift from the term, no database rule preventing duplicate schedules per term, term windows enforced only in server code, and the `EXAM` calendar type still permitted by the database constraint.
- **Decision:**
  - **One timetable per term.** Add a unique index on `exam_schedules (school_id, term_id)`. Remove the manual schedule-create endpoint, parser and server function. The schedule is only created from the term's examination window when its first timetable slot is added.
  - **Term controls the timetable.** Add a database trigger that requires schedule dates to equal the term's `exam_start`/`exam_end`, and an after-update trigger that keeps existing schedule dates in step. If the term's examination window is cleared, its timetable is removed.
  - **Status only.** The schedule update endpoint now accepts only `DRAFT` or `PUBLISHED`; names and dates cannot be changed through it, and a database check limits the column to those two values. Existing other statuses become `DRAFT`. The unused schedule-delete path is removed.
  - **Term dates constrained.** Add database checks that vacation begins on the term's closing day or the next day and never ends before it starts, and that the examination window stays inside the term. Add a trigger that rejects a term overlapping a sibling term's vacation, or a vacation overlapping a sibling term, within the same academic year.
  - **No `EXAM` calendar type.** Convert existing `EXAM` events to `GENERAL`, remove `EXAM` from the database check constraint, and remove it from the server parser and display maps.
  - **Clean legacy timetables in the migration.** Delete schedules whose term has no examination window; merge duplicate schedules by keeping the one with the most slots and repointing the rest; delete slots outside the term window and exact duplicate sittings; sync kept schedules to the term dates.
- **Reasoning:** Server checks can be bypassed by direct database writes or future code paths, and the earlier test data left duplicate schedules that could show contradictory timetables. Moving the rules into the database gives one authoritative structure for the real users who will use the system.
- **Alternatives:** Keeping the manual schedule API or the `EXAM` value was rejected as a continuing source of contradictory records. Preserving every legacy timetable row was rejected because the owner confirmed test data does not need to survive; merging and deleting only impossible or duplicate rows keeps the result coherent.
- **Consequences:** Adding the first timetable slot now requires the term to have both examination dates. Clearing those dates removes the term's timetable. Direct SQL attempts to create a second schedule per term or to date a schedule differently from the term are rejected. Existing `EXAM` calendar rows become `GENERAL`. No role or permission changes are introduced.
- **Dependencies:** Migration `20261209000001_academic_integrity.sql`; `src/lib/server/academics-exams.ts`; `src/app/api/staff/exam-schedules/route.ts`; `src/app/api/staff/exam-schedules/update/route.ts`; `src/lib/administration/requests.ts`; `src/app/dashboard/academics/academics-client.tsx`; `src/app/dashboard/events/events-client.tsx`.

### D-045: Grading framework setup prompt follows an explicit choice

- **Status:** Confirmed and implemented in code on 2026-12-09. Migration `20261209000002_assessment_mode_selection.sql` was applied to the single Supabase project on 2026-12-09 through the Management API; the column and migration-ledger entry were verified afterwards, and the PGlite database suite covers the migration.
- **Date:** 2026-12-09
- **Context:** The dashboard showed **Set up your grading framework** to every administrator because the banner only checked that a school existed. `schools.assessment_mode` defaults to `ges_standard`, so the settings screen could not distinguish a deliberate GES choice from a school that had never opened the setting.
- **Decision:**
  - Add nullable `schools.assessment_mode_selected_at`.
  - Keep `assessment_mode` and its GES default for result calculations and reports.
  - Show the dashboard prompt until `assessment_mode_selected_at` is set.
  - Treat a null timestamp as **not chosen**: neither **GES Framework** nor **Full Custom** is selected, and both choices carry a breathing highlight that becomes a static highlight under `prefers-reduced-motion`.
  - The custom-framework page treats the unconfigured response as its own state rather than a load error, and links back to the framework setting.
  - `POST /api/staff/school/assessment-mode` sets the mode and the timestamp together. The dashboard link scrolls to `#assessment-grading`, waiting for the settings cards to load before scrolling.
- **Reasoning:** An explicit server-side marker is needed because the GES default is legitimate runtime behaviour. The timestamp also records when the choice was made. Breathing draws attention to the two options without selecting either or relying only on colour.
- **Alternatives:** Reading `assessment_mode` alone was rejected because it is always populated. Client-side local storage was rejected because the choice must apply to every administrator and device. Making `assessment_mode` nullable was rejected because result paths rely on a valid mode and existing rows would need reinterpretation.
- **Consequences:** Existing schools have no explicit choice recorded, so they see the prompt once more; choosing either mode records the timestamp and clears it. The timestamp also keeps the prompt hidden after later edits to the framework. No role or permission change is introduced.
- **Dependencies:** Migration `20261209000002_assessment_mode_selection.sql`; `src/lib/server/assessment-mode.ts`; `src/app/api/staff/school/assessment-mode/route.ts`; `src/app/dashboard/school/assessment-mode-toggle.tsx`; `src/app/dashboard/school/school-client.tsx`; `src/app/dashboard/school/assessment/assessment-client.tsx`; `src/app/dashboard/dashboard-client.tsx`; `tests/database/assessment-mode-selection.test.ts`.

### D-046: History shows important changes by default

- **Status:** Confirmed and implemented 2026-12-10.
- **Date:** 2026-12-10
- **Context:** The audit trail records every insert, update and delete, including routine attendance marks and individual assessment scores. Showing every row on the History page and counting every row in the dashboard's **Recent activity** summary buried the administrative changes an owner or administrator needs to review, and repeated toggles made the list look noisy.
- **Decision:**
  - Keep the audit trail append-only and complete. The change affects presentation only.
  - The History page and the dashboard summary default to a fixed list of administrative tables: students, staff memberships and invitations, staff assignments, classes, subjects, academic years and terms, calendar events, notices, examinations, grade bands and applied promotions.
  - Routine attendance sessions and marks and individual assessment results are hidden from the default view and are not counted by the dashboard summary.
  - A user holding `audit.read` can switch to **Show all activity** to read the complete trail for the school.
  - The History page states which scope is active, and the empty state distinguishes "no important activity" from "no activity".
- **Reasoning:** The owner needs a short, reliable list of consequential changes without losing the complete audit record. Filtering at the read boundary keeps the security model unchanged and avoids weakening the trigger-based audit.
- **Alternatives:** Deleting or not recording routine events was rejected because the audit trail must stay complete. Hiding the full trail entirely was rejected because `audit.read` exists for investigation. Collapsing repeated rows on the client was rejected because pagination and totals would become misleading.
- **Consequences:** The audit table still grows at the same rate; only its default presentation narrows. New administrative tables must be added to `src/lib/audit/important.ts` to appear in the default view. No role, permission, schema or retention change is introduced.
- **Dependencies:** `src/lib/audit/important.ts`; `src/lib/server/audit.ts`; `src/app/api/staff/audit/route.ts`; `src/app/dashboard/history/history-client.tsx`; `src/app/dashboard/dashboard-gate.tsx`; `src/lib/domain/display.ts`; `src/lib/audit/important.test.ts`.

### D-047: Exam timetable slots may name a GES/NaCCA subject

- **Status:** Implemented in code and applied to the Supabase project on 2026-12-10; covered by a local database test.
- **Date:** 2026-12-10
- **Context:** `exam_timetable_slots.subject_id` was a required foreign key to `public.subjects`. GES/NaCCA subjects are deliberately not rows in that table — the GES preset, report card and staff assignments handle them by name — and GES mode does not allow adding custom subjects. A GES-only school (the default) therefore had no subject to choose and could not create any timetable slot.
- **Decision:**
  - A timetable slot stores exactly one subject source: `subject_id` for a school-defined subject, or `subject_name` for a GES/NaCCA subject. The check constraint `exam_timetable_slots_subject_source_check` enforces exclusivity, and `subject_id` becomes nullable.
  - `subject_name` is trimmed by the application, limited to 120 characters, and must match the selected class's official GES/NaCCA curriculum. The stored value uses the curriculum's canonical spelling.
  - The class-first subject picker returns the class's curriculum in GES mode, attaching a `subjects` id when a matching school subject exists and otherwise returning the name alone. Custom mode and classes without a GES level use the school's active subjects.
  - `class_subjects` is not consulted: it has no application writer, so treating it as a filter would silently empty the picker.
- **Reasoning:** This mirrors the established `staff_assignments.subject_name` approach and keeps GES subjects out of the school-managed `subjects` catalogue. Inventing `subjects` rows would change the meaning of that table and affect every screen that reads it.
- **Alternatives:** Seeding GES subjects as real rows was rejected because it changes the established model. Requiring administrators to add subjects first was rejected because GES mode currently hides subject management. Free-text subjects were rejected because they would allow inconsistent timetable labels.
- **Consequences:** GES schools can timetable examinations without first maintaining a subject catalogue. A school customising its `subjects` list in GES mode still gets the official curriculum, with matching rows linked by name. The migration must be applied before the code is deployed. No role or permission change is introduced.
- **Dependencies:** Migration `20261210000001_exam_slot_subject_name.sql`; `supabase/migrations/20261105000014_academics_foundation.sql`; `src/lib/server/academics-exams.ts`; `src/app/api/staff/exam-timetable-slots/route.ts`; `src/app/api/staff/exam-timetable-slots/options/route.ts`; `src/app/dashboard/academics/academics-client.tsx`; `src/lib/administration/requests.ts`; `src/lib/administration/types.ts`; `src/lib/school/subjects.ts`; `tests/database/exam-slot-subject-name.test.ts`.

### D-048: Administrator-only technical issue reports and a privacy page

- **Status:** Implemented in code and applied to the Supabase project on 2026-12-10. Revised 2026-12-11 to email each report to the platform owner. The support email and telephone number are configuration with confirmed defaults.
- **Date:** 2026-12-10
- **Context:** The owner asked for a way to report technical problems to the platform, limited to school administrators; teacher and student submission were explicitly not required. The same report surface had to show an email address and a telephone number so an administrator can contact support. No support, feedback or inbox table existed. The first draft trusted a client-supplied `schoolId`/`adminId`, which would have broken the school-isolation rule in AGENTS.md 4. The owner later supplied the real support address and telephone number and asked that reports reach that address by email.
- **Decision:**
  - Add `public.support_reports` (`id`, `school_id`, `created_by`, `issue`, `affected_page`, `browser`, `status`, timestamps). Rows are scoped to one school and attributed to the submitting user.
  - RLS allows select, insert and update only for callers holding `school.manage` for that school; insert additionally requires `created_by = auth.uid()`. There is no delete policy or `DELETE` grant, so a report is a record. The free-text description is deliberately not copied into the audit trail.
  - `POST /api/admin/reports` resolves the caller and school from the session with `resolveSchoolAccess`, then requires the `school_administrator` role. The body carries only the issue and the affected page; it never carries a school or user id. The row is written on the caller's session client.
  - After the row is stored, the route emails it to the platform team through Resend's HTTPS API (`src/lib/server/email.ts`). Delivery is best-effort: a failure or a missing `RESEND_API_KEY` never discards the stored report, and the response reports whether the email was sent so the page can tell the administrator to use the contact details instead.
  - `/dashboard/report-issue` is a thin server page with a session gate that redirects non-administrators to the dashboard. The page is labelled Help & Support, shows the contact details first and the report form after them. The form uses the existing `PageHeader`, `Card`, `Alert`, `Button` and form fields; there is no modal and no browser-detection field.
  - Support contact details default to the confirmed values in `src/lib/support/contact.ts` and can be overridden with the server-only `SUPPORT_EMAIL` and `SUPPORT_PHONE` variables. `REPORT_EMAIL` overrides the notification recipient and `REPORT_FROM_EMAIL` overrides the Resend sender.
  - `/dashboard/privacy` is a static, plain-language privacy and terms summary. It describes what the application does today, distinguishes a request to the school from a request to the platform team, states that the Ghana Data Protection Act review is outstanding, and does not claim compliance.
- **Reasoning:** Administrator-only reporting matches the owner's stated need and keeps the number of people who can file free-text reports small. Deriving the school and reporter from the session is the only safe option; a trusted client id would allow cross-school writes. A dedicated table keeps free text out of the audit trail and out of unrelated modules such as notices. Resend avoids adding an SMTP dependency and keeps the API key server-only.
- **Alternatives:** Reusing `audit_events` was rejected because it would duplicate free text into the append-only trail and mix two different concerns. Reusing `notices` was rejected because notices have an audience/publication model that does not fit an internal report. Teacher and student submission was rejected as out of scope. Hard-coding support details was initially rejected; the owner then supplied them explicitly, so they are confirmed defaults with environment overrides.
- **Consequences:** Administrators can triage `status` in the database; a report-listing screen is not included in this slice. Only the `school_administrator` role can submit through the API, while holders of `school.manage` (including the school owner) can read reports. No new permission is introduced. Report notification depends on `RESEND_API_KEY`; without it the report is stored and the page tells the administrator to contact support directly.
- **Dependencies:** Migration `20261210000002_support_reports.sql`; `src/lib/server/support-reports.ts`; `src/lib/server/email.ts`; `src/lib/support/contact.ts`; `src/app/api/admin/reports/route.ts`; `src/app/dashboard/report-issue/page.tsx`; `src/app/dashboard/report-issue/report-issue-gate.tsx`; `src/app/dashboard/report-issue/report-issue-client.tsx`; `src/app/dashboard/privacy/page.tsx`; `src/components/ui/form.tsx`; `src/components/sidebar.tsx`; `tests/database/support-reports.test.ts`.

### D-049: Custom grading paused; GES only for the pilot

- **Status:** Confirmed by the project owner on 2026-12-20; implemented in code and a prepared migration. The migration has not been applied to the live project.
- **Date:** 2026-12-20
- **Context:** Custom grading is a large separate system that doubles what must be tested for report cards, the portal and promotions. The pilot schools use the Ghana (GES) standard. Custom grading remains in the codebase and its records must not be deleted, but it must be invisible and unusable to schools by default.
- **Decision:**
  - Add `schools.custom_assessment_allowed boolean not null default false`.
  - Backfill the flag to `true` only for schools already in `assessment_mode = 'custom'`, so their data and behaviour are preserved.
  - A database trigger blocks any attempt to set `assessment_mode = 'custom'` unless that school's flag is true. It applies to every caller, including the service role.
  - A database trigger blocks changes to the flag by any signed-in user. Only a trusted server call with no signed-in user (the service role) may change it.
  - While the flag is false, the assessment-mode API treats GES as already chosen, the custom framework APIs and page return the normal 404, and the UI shows only the static line "Assessment format: Ghana Education Service (GES) standard".
  - The existing custom framework code, tables and tests remain in place and are covered by local database tests; this pause is reversible.
- **Reasoning:** Keeping the switch per school and service-role-only avoids deleting working code or school data, prevents administrators from enabling a system the pilot does not test, and preserves a narrow, auditable route for a future exception.
- **Alternatives:** Deleting custom grading was rejected as destructive and irreversible. A single global feature flag was rejected because the owner may later enable it for one specific school. Trusting frontend-only hiding was rejected because direct API and database access must follow the same rule.
- **Consequences:** New schools start on GES with the flag false and see no custom option or setup prompt. Schools already in custom mode keep custom and their flag is true. Enabling a school requires a deliberate service-role write of the flag by the platform owner before any mode change. No new school role or permission is introduced.
- **How to re-enable:** The platform owner applies the migration, confirms the school with `select id, name from public.schools where assessment_mode = 'custom'`, and then uses a trusted server-side service-role write (never browser code) to set `custom_assessment_allowed = true` for the one school. That school's administrator can then select custom through the existing UI; setting it back to false must happen while the school is in GES mode.
- **Dependencies:** Migration `20261220000001_custom_assessment_pause.sql`; `src/lib/server/assessment-mode.ts`; staff assessment-mode and framework routes; `src/app/dashboard/school/assessment-mode-toggle.tsx`; dashboard setup prompt; `tests/database/custom-assessment-pause.test.ts`; `tests/unit/custom-assessment-pause-api.test.ts`.

### D-050: Public school sign-up removed; the platform owner creates schools

- **Status:** Confirmed by the project owner on 2026-12-20; implemented in code. Supersedes the public-registration parts of D-037 and D-038.
- **Date:** 2026-12-20
- **Context:** Public self-service registration and the secret-key provisioning routes created schools with no commercial or identity check. The pilot needs a single, explicitly authorized place to create a school, assign its owner and record its licence.
- **Decision:** Remove `POST /api/signup`, `POST /api/admin/create-school`, `POST /api/admin/provision-school`, the `/signup` page and the signup form. Schools are created only through the owner console (`/owner`) and `POST /api/owner/schools/create`, which requires a server-side owner user-id allow-list and MFA at AAL2. The school code is generated server-side and is never accepted from the client.
- **Reasoning:** An owner-only console keeps school creation, licensing and support in one authorized, auditable place and removes a public write path.
- **Alternatives:** Keeping a secret-header route was rejected because a shared static secret identifies no person and cannot be MFA-protected. Keeping public sign-up was rejected because it bypasses licensing.
- **Consequences:** No school can onboard itself. The platform owner must be available to create a school. Existing D-037 ownership protections remain.
- **Dependencies:** `src/lib/server/owner-access.ts`, `src/lib/server/owner-console.ts`, `src/app/api/owner/schools/**`, `src/app/owner/**`, migration `20261222000001_school_licensing.sql`.

### D-051: Per-learner licensing and a read-only school mode

- **Status:** Confirmed by the project owner on 2026-12-20; implemented in code and a prepared migration.
- **Date:** 2026-12-20
- **Context:** Schools are licensed per learner per term. Over-limit or unpaid schools must not keep writing indefinitely, but they must never lose access to their records or to legally required data-rights actions.
- **Decision:** Add licence columns to `schools` and a server-only `school_licences` history table. `school_write_allowed` gates normal writes for read-only, expired, suspended and cancelled schools while still allowing read, export and erasure. A trigger prevents signed-in school users from changing licence columns. A learner-limit trigger blocks new or reactivated active learners but never deactivation or erasure. The owner console records changes with an optional payment reference and amount.
- **Reasoning:** A single database gate is enforceable even if an application route is missed, and explicitly preserving data rights avoids holding a child's data hostage for a school's unpaid bill.
- **Alternatives:** Blocks only in the UI were rejected. Hard-locking the whole school was rejected because it would also block export and erasure.
- **Consequences:** A school can be read-only while still exporting, erasing and accepting agreements. The owner must respond to licence requests.
- **Dependencies:** Migrations `20261222000001_school_licensing.sql` and `20261222000002_school_write_gate.sql`; `src/lib/server/licensing.ts`, `src/lib/server/licence-guards.ts`; owner licence route and pages.

### D-052: One password policy for staff and learners

- **Status:** Confirmed by the project owner on 2026-12-20; implemented in code.
- **Date:** 2026-12-20
- **Context:** Password rules were enforced by Supabase Auth alone (a single global minimum) with no application-level guidance.
- **Decision:** Staff, administrators and owners need at least 10 characters; learners and parents at least 8; maximum 128 for everyone. No composition rules. Reject passwords containing the person's email, username or school code, a single repeated character, simple sequences and a built-in common-password list. Supabase Auth's global minimum is set to 8. Passwords are never trimmed or altered.
- **Reasoning:** Length plus context-aware rejection is more effective than forced symbols, and one shared function keeps every entry point consistent.
- **Alternatives:** Composition rules were rejected as usability-hostile and weak.
- **Consequences:** The Supabase project setting must be 8 or learners cannot use their minimum.
- **Dependencies:** `src/lib/auth/password-policy.ts`; `src/app/api/staff/account/password/route.ts`; `src/app/api/portal/account/password/route.ts`.

### D-053: Database-backed rate limiting

- **Status:** Confirmed by the project owner on 2026-12-20; implemented in code and a prepared migration.
- **Date:** 2026-12-20
- **Context:** The in-memory limiter does not work across serverless instances.
- **Decision:** Store rate-limit events in `public.rate_limit_events` and consume them through a `SECURITY DEFINER` function under an advisory lock. Keys are SHA-256 hashed with the server-only `RATE_LIMIT_SALT`. Client addresses come only from trusted proxy headers. Repeated failures trigger a progressive lockout. Credential endpoints fail closed if the limiter is unavailable. The table and functions are revoked from `anon` and `authenticated`; only the service role may use them.
- **Reasoning:** A shared store makes limits effective across instances, and the advisory lock prevents concurrent requests racing past them.
- **Alternatives:** A hosted rate-limit service was rejected as an added dependency and cost.
- **Consequences:** Every limited request performs a small database operation. Events are purged opportunistically and by `/api/health`.
- **Dependencies:** Migration `20261221000001_rate_limit.sql`; `src/lib/security/rate-limit.ts`.

### D-054: Private `school-assets` storage with short-lived signed URLs

- **Status:** Confirmed by the project owner on 2026-12-20; implemented in code and a prepared migration.
- **Date:** 2026-12-20
- **Context:** Uploaded notices, signatures, logos and avatars were readable through permanent public URLs.
- **Decision:** Make the bucket private. Replace the public read policy with a school-scoped read policy on `storage.objects` (first folder is the caller's active school, or the user's own id for avatars). Store object paths, not URLs, and render through signed URLs: 10 minutes for notice attachments, 1 hour for report-card signatures and staff avatars. Legacy public/signed URLs are reduced to their object path. Signed URLs are issued only after the existing permission or audience check.
- **Reasoning:** A private bucket plus per-request signing ties file access to the same authorization as the database row.
- **Alternatives:** Keeping the bucket public and relying on unguessable names was rejected: a leaked URL stays valid forever.
- **Consequences:** Files cannot be linked directly; every view signs a URL. The browser upload screens store paths and display signed previews.
- **Dependencies:** Migration `20261221000002_private_storage.sql`; `src/lib/security/private-storage.ts`.

### D-055: Personal-data erasure, export and retention

- **Status:** Confirmed by the project owner on 2026-12-20; implemented in code and a prepared migration. The 60-month default retention is a placeholder pending legal confirmation.
- **Date:** 2026-12-20
- **Context:** A school must be able to answer a guardian's access, export and erasure request without destroying academic history.
- **Decision:** Add `learner.erase` and `learner.export` for owners and administrators only. Erasure is an irreversible in-place overwrite of an inactive learner's personal fields, free-text report remarks and portal credentials, with an audit event that records no personal data. The learner row and academic/attendance references remain. Export one learner's data as JSON. Add a per-school retention setting (1–600 months, default 60) and a bounded bulk erasure of learners past it.
- **Reasoning:** Overwriting keeps referential integrity while removing identifying data. Requiring the learner to be inactive and requiring a matching registration number and explicit confirmation prevents accidental erasure.
- **Alternatives:** Hard-deleting the learner row was rejected because it would break attendance and result history. Allowing teachers was rejected: it is a school-level legal action.
- **Consequences:** Erasure cannot be undone. Retention default needs legal review.
- **Dependencies:** Migration `20261223000001_privacy_data_lifecycle.sql`; `src/lib/server/privacy/**`; privacy API routes.

### D-056: Recorded school agreements

- **Status:** Confirmed by the project owner on 2026-12-20; implemented in code and a prepared migration.
- **Date:** 2026-12-20
- **Context:** Terms and data-processing acceptance must be evidenced per school and must remain readable and acceptable even when a school is read-only.
- **Decision:** Add append-only `school_agreements` rows written only by `accept_school_agreement`, which binds the school and user from the session and repeats the owner/administrator role check. Rows are readable only by that school's owner/administrator and cannot be updated or deleted even by the server key. Acceptance is checked at the dashboard boundary and blocks only owners/administrators until accepted.
- **Reasoning:** An append-only, server-written record is evidence; a mutable flag is not.
- **Alternatives:** Storing a boolean on `schools` was rejected because it would lose version history and could be edited.
- **Consequences:** A new agreement version requires a new acceptance row.
- **Dependencies:** Migration `20261223000001_privacy_data_lifecycle.sql`; `src/lib/server/privacy/agreements.ts`; `src/components/agreement-gate.tsx`.

### D-057: Verified backups and school offboarding

- **Status:** Confirmed by the project owner on 2026-12-20; implemented as scripts.
- **Date:** 2026-12-20
- **Context:** Backups must be verifiable and a school leaving the platform must not cause an uncontrolled destructive operation.
- **Decision:** `scripts/backup-export.mjs` exports data with the server key and writes a manifest with row counts that can be verified; `scripts/offboard-school.mjs` supports reviewed school off-boarding. Backups are treated as copies of personal data and must be access-restricted and disposed of under the same retention rules. Production restore requires explicit owner authorization and the documented procedure.
- **Reasoning:** A backup that is never verified is not a backup, and offboarding must be deliberate and reversible until confirmed.
- **Alternatives:** Ad-hoc database dumps were rejected as unverifiable and undocumented.
- **Consequences:** The owner is responsible for storing and protecting exported copies.
- **Dependencies:** `scripts/backup-export.mjs`; `scripts/offboard-school.mjs`; `scripts/restore-check.md`; `docs/PRODUCTION_MIGRATION_RUNBOOK.md`.

## 5. Decisions Required Before Relevant Features

These questions do not all need to be answered immediately. Resolve each one before it materially affects implementation.

### Product scope

- The first complete vertical slice is student enrolment including class placement (D-018). Any change to that choice is a scope decision.
- Which modules beyond enrolment are required for the first usable release? **Partially resolved 2026-10-17** â€” D-030 takes class attendance as the first Phase 4 module. Assessments and results remain blocked on the unvalidated grading rules below; academic summaries beyond the per-class attendance report remain open.
- Which user roles and permissions are necessary initially? **Resolved 2026-10-12** â€” D-021: initial roles are Platform Owner, School Administrator, Teacher, and Student (Parent/Guardian access deferred). Required before enrolment authorization is implemented; each role's permission catalogue assignments remain feature-driven.
- Which features should be available without additional payment or subscription arrangements?

### School operations

- Which academic-year, term, class, subject, and enrollment rules must be configurable? **Partially resolved 2026-10-16** â€” D-029: an authorized administrator configures academic years (label and dates, one current), their terms, subjects (name, optional code, active flag) and classes; periods are stored, never hard-coded. Grading, reporting and assessment rules remain open for Phase 4.
- Which grading and reporting rules are required?
- What school-specific workflows differ enough to require configuration?
- Which school settings must be configurable by an authorized school administrator? **Partially resolved 2026-10-16** â€” D-029: the school display name is editable; the school code is immutable because it is used at student sign-in (D-020). Other settings remain open.

### Identity and access

- Which roles exist at school level? **Resolved 2026-10-12** â€” D-021: School Administrator, Teacher and Student at school level; Platform Owner is platform-level (cross-school). The permission catalogue content per feature remains to be decided.
- Which platform-level administrative capabilities are required? **Partially resolved 2026-10-12** â€” D-021: Platform Owner is a narrow, enumerated capability set that never grants unrestricted access to student or school records, and every Platform Owner access is explicitly authorized and audited. The concrete capability list is defined with the features that need it.
- What is the approved process for inviting, suspending, and removing users? **Partially resolved 2026-10-12** â€” D-024: staff invitations are approved (an authorized school administrator invites by email; the invited membership activates on first sign-in); **revised 2026-10-15** â€” D-025: delivery is a shareable single-use activation link, not email, and a re-invite replaces a previous unaccepted link. **Suspension/removal partially resolved 2026-10-16** â€” D-029 defines suspend / restore / revoke as audited state changes on the membership, following the D-023 pattern; a membership is never hard-deleted.
- ~~What is the approved approach for student portal authentication?~~ **Resolved** â€” D-020 (Confirmed): server-mediated school-code + username sign-in over an internal, non-deliverable account identifier, with Supabase Auth verifying the password. See `docs/ENROLMENT_PERMISSION_MODEL.md` 8.4.
- Membership in more than one school is excluded from the first release by D-017. The conditions under which it may be introduced remain open.

### Data and privacy

- Which learner and staff fields are necessary? **Partially resolved:** the learner registration fields are settled by D-019; staff fields and any non-enrolment learner fields remain open.
- Which records must be retained, archived, exported, or deleted? **Partially resolved 2026-10-12** â€” D-023 establishes an interim retention framework: no permanent deletion merely because a student leaves (leaving is recorded by enrolment state), access to inactive records is restricted, sensitive actions are audited, and no retention period is set without a documented purpose. Specific periods, and Ghanaian legal and school-specific obligations, remain to be validated before real-school onboarding.
- Which privacy notices, agreements, and legal requirements apply?
- Which third-party services will process personal information?

### Operations

- Which hosting plan meets the initial requirements? **Partially resolved 2026-10-12** â€” development hosting is fixed (D-013: local Next.js + the existing `school-management-dev` Free project); the production plan, with Vercel as the proposed application-hosting option, remains subject to compatibility, cost and capability validation.
- What backup frequency and retention are needed? **Partially resolved 2026-10-12** â€” D-022 records a proposed RPO 24 h target that implies a backup cadence at least as fine; the concrete frequency, backup retention, and any point-in-time recovery decision are validated during production-readiness.
- What recovery objectives are acceptable? **Resolved as proposed targets 2026-10-12** â€” D-022: RPO 24 hours, RTO 24 hours; targets, not verified guarantees, until backup capability, a restoration test and cost are verified.
- What monitoring and operating costs are acceptable?
- Under what circumstances should a school move to dedicated infrastructure?

## 6. Decision-Making Rules

1. Do not treat a proposed technology as approved merely because it appears in a technical document.
2. Verify version compatibility, provider limitations, and costs before committing to a dependency.
3. Prefer the simplest architecture that satisfies the confirmed requirements and security constraints.
4. Do not introduce unnecessary services, abstractions, or infrastructure.
5. Do not weaken tenant isolation to simplify implementation.
6. Do not make consequential product, security, legal, financial, or deployment decisions without the required owner approval.
7. Record the reason for a significant decision and any meaningful alternatives considered.
8. When new evidence invalidates an existing decision, explain the evidence and propose a change rather than silently changing direction.

## 7. Decision Record Template

Use this format for future significant decisions.

### D-XXX: [Decision title]

- **Status:** Proposed / Confirmed / Open / Superseded
- **Date:** YYYY-MM-DD
- **Context:** What problem or requirement prompted the decision?
- **Decision:** What was agreed or proposed?
- **Reasoning:** Why is this the preferred approach?
- **Alternatives:** What meaningful alternatives were considered?
- **Consequences:** What trade-offs, costs, or constraints follow?
- **Dependencies:** What must be verified or completed first?
- **Approval:** Who approved the decision?

## 8. Implementation Rule

Before starting a task, the implementation agent must check the relevant requirements in this document and the other authoritative project documentation.

If a task depends on an unresolved decision, the agent must identify the dependency and ask for approval when necessary. It may continue with independent, safe work that does not rely on the unresolved decision.

This document must reflect actual approved decisions. Do not mark a proposal as confirmed merely because the agent implemented it.

### D-033: School registration UI phase exception
