# Legal Review Needed (Batch 3)

This is not legal advice. The items below were written from the current code and product behaviour and must be confirmed by a qualified Ghanaian lawyer before real schools (and real children's data) use the platform.

## Texts to review
- `src/app/privacy/page.tsx` (privacy notice): confirm controller/processor roles, lawful basis, children's data handling, retention wording, rights process, breach-notification wording, cross-border transfer position, and the list of processors/services.
- `src/app/terms/page.tsx` (terms of use): confirm the service contract, school responsibilities, acceptable use, suspension/termination, liability, governing law/dispute terms.
- The in-product school agreement gate (Batch 3 migration + dashboard layout): confirm the exact wording shown to school owners/administrators, that clicking acceptance is valid evidence, and the required agreement versioning.
- `src/app/contact/page.tsx`: confirm the onboarding/contact wording and that no personal data is requested through public channels.

## Defaults / product decisions to confirm
- **Inactive-learner retention default:** 60 months (`school_retention_settings.retention_months`, Batch 3 migration). This is a placeholder default only; confirm the lawful/appropriate period and whether it differs by record type.
- **Erasure behaviour:** personal fields are overwritten and portal credentials removed for inactive learners; non-identifying academic/attendance records may remain. Confirm this meets Ghana Data Protection Act, 2012 (Act 843) and education-record obligations.
- **Date of birth handling on erasure:** reduced to 1 January of the birth year (to satisfy the existing NOT NULL/valid-date constraint). Confirm this minimisation is acceptable.
- **Retained identifiers after erasure:** the registration number is kept as the school's record reference, and attendance/results rows are kept but their learner link now points to a placeholder record. Confirm whether the registration number must also be replaced, and how attendance notes or other free text that may mention the child should be handled.
- **Health/medical notes:** treated as sensitive/confidential, visible only to authorised school staff, not printed on report cards. Confirm classification and any extra consent/safeguard requirements.
- **Guardian/student contact details:** confirm consent/notice requirements for collecting and storing guardian phone/email and optional student email.
- **Audit logs:** store actor/ids/changed field names (no personal values). Confirm retention period and access rules.
- **Breach handling:** confirm notification duties and timelines under Act 843 and any sector rules.
- **Processors/transfers:** confirm Supabase, the hosting provider, and the configured email delivery service are acceptable processors and document their locations/data-transfer terms.

## Operational confirmations (not legal text)
- Confirm support contact details are set to a dedicated platform email and a WhatsApp Business number via env vars (no personal contact details in code).
- Confirm a production deployment record names the actual hosting, database region, and email provider in use.
