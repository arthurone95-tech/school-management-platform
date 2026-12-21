import type { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import {
  actAsServiceRole,
  actAsSystem,
  actAsUser,
  createTestDatabase,
} from "./harness";

/**
 * Batch 3 privacy/data-lifecycle migration: school agreements, learner
 * erasure/export permissions, retention settings and the erasure function.
 *
 * Two schools are seeded so every check can also prove that school A cannot
 * read or change school B's data. PGlite is not Supabase, so these checks
 * supplement rather than replace verification on a real non-production project.
 */

const SCHOOL_A = "11111111-1111-1111-1111-111111111111";
const SCHOOL_B = "22222222-2222-2222-2222-222222222222";

const OWNER_A = "aaaaaaaa-0000-4000-8000-000000000001";
const ADMIN_A = "aaaaaaaa-0000-4000-8000-000000000002";
const TEACHER_A = "aaaaaaaa-0000-4000-8000-000000000003";
const OWNER_B = "bbbbbbbb-0000-4000-8000-000000000001";

const OWNER_MEMBERSHIP_A = "aaaaaaaa-3333-4000-8000-000000000001";
const ADMIN_MEMBERSHIP_A = "aaaaaaaa-3333-4000-8000-000000000002";
const TEACHER_MEMBERSHIP_A = "aaaaaaaa-3333-4000-8000-000000000003";
const OWNER_MEMBERSHIP_B = "bbbbbbbb-3333-4000-8000-000000000001";

const INACTIVE_LEARNER_A = "aaaaaaaa-5555-4000-8000-000000000001";
const ACTIVE_LEARNER_A = "aaaaaaaa-5555-4000-8000-000000000002";
const INACTIVE_LEARNER_B = "bbbbbbbb-5555-4000-8000-000000000001";

let db: PGlite;
let supportsReadOnly = false;

beforeAll(async () => {
  db = await createTestDatabase({
    // Another batch's storage migration is unrelated to privacy/erasure and
    // depends on storage objects this local harness does not model.
    skip: ["20261221000002_private_storage.sql"],
  });

  // The read-only/licensing columns are added by another batch's migration.
  // Exercise read-only behaviour only when they are present; on this branch
  // they may not be applied yet.
  const readOnlyColumn = await db.query(
    `select 1 from information_schema.columns
     where table_schema = 'public' and table_name = 'schools' and column_name = 'read_only'`,
  );
  supportsReadOnly = readOnlyColumn.rows.length > 0;

  await db.exec(`
    insert into public.schools (id, name, code) values
      ('${SCHOOL_A}', 'Alpha Basic School', 'ALPHA01'),
      ('${SCHOOL_B}', 'Brave Basic School', 'BRAVE12');

    insert into auth.users (id) values
      ('${OWNER_A}'), ('${ADMIN_A}'), ('${TEACHER_A}'), ('${OWNER_B}');

    insert into public.school_members (id, school_id, user_id, role, status) values
      ('${OWNER_MEMBERSHIP_A}', '${SCHOOL_A}', '${OWNER_A}', 'school_owner', 'active'),
      ('${ADMIN_MEMBERSHIP_A}', '${SCHOOL_A}', '${ADMIN_A}', 'school_administrator', 'active'),
      ('${TEACHER_MEMBERSHIP_A}', '${SCHOOL_A}', '${TEACHER_A}', 'teacher', 'active'),
      ('${OWNER_MEMBERSHIP_B}', '${SCHOOL_B}', '${OWNER_B}', 'school_owner', 'active');

    insert into public.learners (
      id, school_id, registration_number, first_name, last_name, gender,
      date_of_birth, residential_address, guardian_phone, guardian_email,
      student_email, health_status, username, status, portal_access_state
    ) values
      ('${INACTIVE_LEARNER_A}', '${SCHOOL_A}', 'A-001', 'Ama', 'Owusu', 'female',
       '2015-03-02', '1 Alpha Street', '+233200000001', 'guardian.ama@example.org',
       'ama.student@example.org', 'Asthma - inhaler kept in office', 'ama.owusu', 'inactive', 'none'),
      ('${ACTIVE_LEARNER_A}', '${SCHOOL_A}', 'A-002', 'Kofi', 'Mensah', 'male',
       '2014-07-18', '2 Alpha Street', '+233200000002', null,
       null, null, 'kofi.mensah', 'active', 'none'),
      ('${INACTIVE_LEARNER_B}', '${SCHOOL_B}', 'B-001', 'Yaa', 'Asare', 'female',
       '2015-01-09', '1 Brave Street', '+233200000003', null,
       null, null, 'yaa.asare', 'inactive', 'none');

    insert into public.learner_portal_credentials (
      school_id, learner_id, purpose, credential_hash, expires_at
    ) values (
      '${SCHOOL_A}', '${INACTIVE_LEARNER_A}', 'reset',
      repeat('a', 64), now() + interval '1 day'
    );

    insert into public.report_cards (
      school_id, learner_id, teacher_remarks, conduct, attitude, interest, headmaster_remark
    ) values (
      '${SCHOOL_A}', '${INACTIVE_LEARNER_A}',
      'Ama is a hardworking pupil', 'Very good', 'Positive', 'Science',
      'Keep it up, Ama'
    );
  `);
});

afterAll(async () => {
  await db.close();
});

beforeEach(async () => {
  await actAsSystem(db);
  // Reset mutable state so each test starts from the seeded baseline. Erasure
  // is irreversible in production, so the fixture is restored deliberately
  // here (as the database owner) rather than reusing an erased learner.
  await db.exec(`
    update public.school_members set status = 'active';
    truncate public.school_agreements;
    delete from public.school_retention_settings;
    delete from public.audit_events
      where action in ('agreement.accepted', 'learner.personal_data_erased');

    update public.learners set
      first_name = 'Ama', last_name = 'Owusu', gender = 'female',
      date_of_birth = '2015-03-02', residential_address = '1 Alpha Street',
      guardian_phone = '+233200000001', guardian_email = 'guardian.ama@example.org',
      student_email = 'ama.student@example.org',
      health_status = 'Asthma - inhaler kept in office',
      username = 'ama.owusu', auth_user_id = null, portal_access_state = 'none',
      erased_at = null, erased_by = null
    where id = '${INACTIVE_LEARNER_A}';

    delete from public.learner_portal_credentials where learner_id = '${INACTIVE_LEARNER_A}';
    insert into public.learner_portal_credentials (
      school_id, learner_id, purpose, credential_hash, expires_at
    ) values (
      '${SCHOOL_A}', '${INACTIVE_LEARNER_A}', 'reset', repeat('a', 64), now() + interval '1 day'
    );

    update public.report_cards set
      teacher_remarks = 'Ama is a hardworking pupil', conduct = 'Very good',
      attitude = 'Positive', interest = 'Science', headmaster_remark = 'Keep it up, Ama'
    where learner_id = '${INACTIVE_LEARNER_A}';
  `);

  if (supportsReadOnly) {
    await db.exec(
      `update public.schools set read_only = false where id in ('${SCHOOL_A}', '${SCHOOL_B}')`,
    );
  }
});

async function count(table: string, where = ""): Promise<number> {
  await actAsSystem(db);
  const result = await db.query<{ n: number }>(
    `select count(*)::int as n from public.${table} ${where}`,
  );
  return result.rows[0]?.n ?? -1;
}

describe("permission catalogue", () => {
  it("grants erasure/export to owners and administrators, never teachers", async () => {
    await actAsSystem(db);
    const result = await db.query<{ role: string; permission: string }>(
      `select role, permission from public.role_permissions
       where permission in ('learner.erase', 'learner.export')
       order by role, permission`,
    );
    const pairs = result.rows.map((r) => `${r.role}:${r.permission}`);
    expect(pairs).toContain("school_owner:learner.erase");
    expect(pairs).toContain("school_owner:learner.export");
    expect(pairs).toContain("school_administrator:learner.erase");
    expect(pairs).toContain("school_administrator:learner.export");
    expect(pairs.some((p) => p.startsWith("teacher:"))).toBe(false);
  });
});

describe("school agreements", () => {
  it("records acceptance and keeps it readable only inside that school", async () => {
    await actAsUser(db, OWNER_A);
    const accepted = await db.query<{ result: Record<string, unknown> }>(
      `select public.accept_school_agreement('terms', '2026-12-21') as result`,
    );
    expect(accepted.rows[0]?.result.ok).toBe(true);

    await actAsUser(db, OWNER_A);
    const ownRows = await db.query<{ school_id: string }>(
      `select school_id from public.school_agreements`,
    );
    expect(ownRows.rows.map((r) => r.school_id)).toEqual([SCHOOL_A]);

    // School B cannot see school A's acceptance.
    await actAsUser(db, OWNER_B);
    const otherRows = await db.query<{ n: number }>(
      `select count(*)::int as n from public.school_agreements`,
    );
    expect(otherRows.rows[0]?.n).toBe(0);
  });

  it("allows an administrator but refuses a teacher or an unrelated school owner", async () => {
    await actAsUser(db, ADMIN_A);
    const admin = await db.query(`select public.accept_school_agreement('data_processing', '2026-12-21')`);
    expect(admin.rows).toHaveLength(1);

    await actAsUser(db, TEACHER_A);
    await expect(
      db.query(`select public.accept_school_agreement('terms', '2026-12-21')`),
    ).rejects.toThrow(/not_permitted/);

    // Owner B is a valid owner, but the row must belong to school B, never A.
    await actAsUser(db, OWNER_B);
    await db.query(`select public.accept_school_agreement('terms', '2026-12-21')`);
    expect(await count("school_agreements", `where school_id = '${SCHOOL_B}'`)).toBe(1);
  });

  it("is append-only: acceptance rows cannot be edited or deleted", async () => {
    await actAsUser(db, OWNER_A);
    await db.query(`select public.accept_school_agreement('terms', '2026-12-21')`);

    // The server key has no update/delete grant...
    await actAsServiceRole(db);
    await expect(
      db.exec(`update public.school_agreements set version = 'changed'`),
    ).rejects.toThrow(/permission denied/);

    // ...and the trigger stops even the table owner from rewriting evidence.
    await actAsSystem(db);
    await expect(
      db.exec(`update public.school_agreements set version = 'changed'`),
    ).rejects.toThrow(/append-only/);
    await expect(
      db.exec(`delete from public.school_agreements`),
    ).rejects.toThrow(/append-only/);
  });

  it("still works while the school is read-only, and writes an audit event", async (context) => {
    if (!supportsReadOnly) context.skip();
    await actAsSystem(db);
    await db.exec(`update public.schools set read_only = true where id = '${SCHOOL_A}'`);

    await actAsUser(db, OWNER_A);
    // The normal manage permission is blocked in read-only mode (Batch 2 gate)...
    const manage = await db.query<{ value: boolean }>(
      `select public.has_school_permission('${SCHOOL_A}', 'school.manage') as value`,
    );
    expect(manage.rows[0]?.value).toBe(false);
    // ...but agreement acceptance is an approved data-rights action.
    await db.query(`select public.accept_school_agreement('terms', '2026-12-21')`);

    expect(await count("school_agreements", `where school_id = '${SCHOOL_A}'`)).toBe(1);
    const audit = await db.query<{ action: string; details: unknown }>(
      `select action, details from public.audit_events
       where school_id = '${SCHOOL_A}' and action = 'agreement.accepted'`,
    );
    expect(audit.rows).toHaveLength(1);
    expect(JSON.stringify(audit.rows[0]?.details)).not.toContain("Alpha Basic");
  });
});

describe("learner personal-data erasure", () => {
  async function erase(learnerId: string, schoolId = SCHOOL_A) {
    return db.query<{ result: Record<string, unknown> }>(
      `select public.erase_learner_personal_data($1, $2, 'Requested by guardian') as result`,
      [schoolId, learnerId],
    );
  }

  it("overwrites personal fields, clears free text, removes portal credentials and keeps references", async () => {
    await actAsSystem(db);
    const before = await count("learners", `where id = '${INACTIVE_LEARNER_A}'`);

    await actAsUser(db, OWNER_A);
    const result = await erase(INACTIVE_LEARNER_A);
    expect(result.rows[0]?.result.ok).toBe(true);

    // Row still exists (no reference-breaking delete).
    expect(await count("learners", `where id = '${INACTIVE_LEARNER_A}'`)).toBe(before);

    await actAsSystem(db);
    const learner = await db.query<Record<string, unknown>>(
      `select first_name, last_name, residential_address, guardian_phone,
              guardian_email, student_email, health_status, username,
              auth_user_id, portal_access_state, erased_at, erased_by,
              registration_number, date_of_birth
       from public.learners where id = '${INACTIVE_LEARNER_A}'`,
    );
    const row = learner.rows[0] ?? {};
    expect(row.first_name).toBe("Erased");
    expect(row.last_name).toBe("Learner");
    expect(row.residential_address).toBe("Erased");
    expect(row.guardian_phone).toBe("0000000000");
    expect(row.guardian_email).toBeNull();
    expect(row.student_email).toBeNull();
    expect(row.health_status).toBeNull();
    expect(row.auth_user_id).toBeNull();
    expect(row.portal_access_state).toBe("none");
    expect(row.erased_at).not.toBeNull();
    expect(row.erased_by).toBe(OWNER_A);
    expect(String(row.username)).toMatch(/^[a-z][a-z0-9]*$/);
    expect(String(row.username).length).toBeLessThanOrEqual(32);

    const credentialCount = await count(
      "learner_portal_credentials",
      `where learner_id = '${INACTIVE_LEARNER_A}'`,
    );
    expect(credentialCount).toBe(0);

    const card = await db.query<Record<string, unknown>>(
      `select teacher_remarks, conduct, attitude, interest, headmaster_remark
       from public.report_cards where learner_id = '${INACTIVE_LEARNER_A}'`,
    );
    expect(card.rows[0]).toEqual({
      teacher_remarks: null,
      conduct: null,
      attitude: null,
      interest: null,
      headmaster_remark: null,
    });

    const audit = await db.query<{ details: unknown }>(
      `select details from public.audit_events
       where action = 'learner.personal_data_erased'
         and target_id = '${INACTIVE_LEARNER_A}'`,
    );
    expect(audit.rows).toHaveLength(1);
    const details = JSON.stringify(audit.rows[0]?.details);
    expect(details).not.toContain("Ama");
    expect(details).not.toContain("Asthma");

    // A second erasure is refused.
    await actAsUser(db, OWNER_A);
    await expect(erase(INACTIVE_LEARNER_A)).rejects.toThrow(/already_erased/);
  });

  it("refuses an active learner, a teacher, and another school's owner", async () => {
    await actAsUser(db, OWNER_A);
    await expect(erase(ACTIVE_LEARNER_A)).rejects.toThrow(/learner_not_inactive/);

    await actAsUser(db, TEACHER_A);
    await expect(erase(INACTIVE_LEARNER_A)).rejects.toThrow(/not_permitted/);

    await actAsUser(db, OWNER_B);
    await expect(erase(INACTIVE_LEARNER_A)).rejects.toThrow(/not_permitted/);
    // Even naming school B with a school A learner id fails.
    await expect(erase(INACTIVE_LEARNER_A, SCHOOL_B)).rejects.toThrow(/not_permitted|learner_not_found/);

    await actAsSystem(db);
    const stillThere = await db.query<{ erased_at: string | null }>(
      `select erased_at from public.learners where id = '${INACTIVE_LEARNER_A}'`,
    );
    expect(stillThere.rows[0]?.erased_at).toBeNull();
  });

  it("remains available while the school is read-only", async (context) => {
    if (!supportsReadOnly) context.skip();
    await actAsSystem(db);
    await db.exec(`update public.schools set read_only = true where id = '${SCHOOL_A}'`);

    await actAsUser(db, OWNER_A);
    const result = await erase(INACTIVE_LEARNER_A);
    expect(result.rows[0]?.result.ok).toBe(true);
  });
});

describe("retention settings", () => {
  it("is readable and writable only by the owning school", async () => {
    await actAsUser(db, OWNER_A);
    await db.query(
      `insert into public.school_retention_settings (school_id, retention_months)
       values ($1, 36)`,
      [SCHOOL_A],
    );

    const own = await db.query<{ retention_months: number }>(
      `select retention_months from public.school_retention_settings`,
    );
    expect(own.rows.map((r) => r.retention_months)).toEqual([36]);

    await actAsUser(db, OWNER_B);
    const other = await db.query<{ n: number }>(
      `select count(*)::int as n from public.school_retention_settings`,
    );
    expect(other.rows[0]?.n).toBe(0);

    const update = await db.query(
      `update public.school_retention_settings set retention_months = 12`,
    );
    expect(update.affectedRows ?? 0).toBe(0);

    await actAsSystem(db);
    const unchanged = await db.query<{ retention_months: number }>(
      `select retention_months from public.school_retention_settings where school_id = '${SCHOOL_A}'`,
    );
    expect(unchanged.rows[0]?.retention_months).toBe(36);
  });
});
