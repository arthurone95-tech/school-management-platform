import type { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import {
  actAsServiceRole,
  actAsSystem,
  actAsUser,
  createTestDatabase,
} from "./harness";

/**
 * Cross-batch integration checks over two schools.
 *
 * Covers the places where the security, licensing/owner and privacy/ops batches
 * meet: read-only mode versus data rights, learner limits versus erasure,
 * erased learners, the learner portal, rate-limit reachability, and cross-school
 * reads of licence, agreement, retention and storage data.
 *
 * PGlite is not Supabase: these checks supplement, never replace, verification
 * on a real non-production project.
 */

const SCHOOL_A = "11111111-1111-1111-1111-111111111111";
const SCHOOL_B = "22222222-2222-2222-2222-222222222222";

const OWNER_A = "aaaaaaaa-0000-4000-8000-000000000001";
const OWNER_B = "bbbbbbbb-0000-4000-8000-000000000001";
const LEARNER_USER_A = "aaaaaaaa-0000-4000-8000-000000000010";
const ERASE_USER_A = "aaaaaaaa-0000-4000-8000-000000000011";

const OWNER_MEMBERSHIP_A = "aaaaaaaa-3333-4000-8000-000000000001";
const OWNER_MEMBERSHIP_B = "bbbbbbbb-3333-4000-8000-000000000001";

const CLASS_A = "aaaaaaaa-4444-4000-8000-000000000001";
const YEAR_A = "aaaaaaaa-4444-4000-8000-000000000002";
const TERM_A = "aaaaaaaa-4444-4000-8000-000000000003";

const ACTIVE_LEARNER_A = "aaaaaaaa-5555-4000-8000-000000000001";
const INACTIVE_LEARNER_A = "aaaaaaaa-5555-4000-8000-000000000002";
const REPORT_ACTIVE_A = "aaaaaaaa-6666-4000-8000-000000000001";
const REPORT_INACTIVE_A = "aaaaaaaa-6666-4000-8000-000000000002";

let db: PGlite;

beforeAll(async () => {
  db = await createTestDatabase();

  await db.exec(`
    insert into public.schools (id, name, code) values
      ('${SCHOOL_A}', 'Alpha Basic School', 'ALPHA01'),
      ('${SCHOOL_B}', 'Brave Basic School', 'BRAVE12');

    insert into auth.users (id) values
      ('${OWNER_A}'), ('${OWNER_B}'), ('${LEARNER_USER_A}'), ('${ERASE_USER_A}');

    insert into public.school_members (id, school_id, user_id, role, status) values
      ('${OWNER_MEMBERSHIP_A}', '${SCHOOL_A}', '${OWNER_A}', 'school_owner', 'active'),
      ('${OWNER_MEMBERSHIP_B}', '${SCHOOL_B}', '${OWNER_B}', 'school_owner', 'active');

    insert into public.school_licences (school_id, plan_name, learner_limit) values
      ('${SCHOOL_A}', 'pilot_free', null),
      ('${SCHOOL_B}', 'pilot_free', null);

    insert into public.classes (id, school_id, name) values
      ('${CLASS_A}', '${SCHOOL_A}', 'JHS 1');

    insert into public.academic_years (id, school_id, name, starts_on, ends_on, is_current) values
      ('${YEAR_A}', '${SCHOOL_A}', '2026/2027', '2026-09-01', '2027-07-31', true);

    insert into public.terms (id, school_id, academic_year_id, name, starts_on, ends_on) values
      ('${TERM_A}', '${SCHOOL_A}', '${YEAR_A}', 'Term 1', '2026-09-01', '2026-12-15');

    insert into public.learners (
      id, school_id, registration_number, first_name, last_name, gender,
      date_of_birth, residential_address, guardian_phone, guardian_email,
      student_email, health_status, username, status, portal_access_state, auth_user_id
    ) values
      ('${ACTIVE_LEARNER_A}', '${SCHOOL_A}', 'A-100', 'Kofi', 'Mensah', 'male',
       '2014-07-18', '2 Alpha Street', '+233200000010', null,
       null, null, 'kofi.mensah', 'active', 'active', '${LEARNER_USER_A}'),
      ('${INACTIVE_LEARNER_A}', '${SCHOOL_A}', 'A-101', 'Ama', 'Owusu', 'female',
       '2015-03-02', '1 Alpha Street', '+233200000001', 'guardian.ama@example.org',
       'ama.student@example.org', 'Asthma - inhaler kept in office', 'ama.owusu',
       'inactive', 'active', '${ERASE_USER_A}');

    insert into public.learner_portal_credentials (
      school_id, learner_id, purpose, credential_hash, expires_at
    ) values (
      '${SCHOOL_A}', '${INACTIVE_LEARNER_A}', 'reset',
      repeat('a', 64), now() + interval '1 day'
    );

    insert into public.report_cards (
      id, school_id, learner_id, class_id, term_id, academic_year_id, status,
      teacher_remarks, conduct, attitude, interest, headmaster_remark
    ) values
      ('${REPORT_ACTIVE_A}', '${SCHOOL_A}', '${ACTIVE_LEARNER_A}', '${CLASS_A}',
       '${TERM_A}', '${YEAR_A}', 'confirmed', 'Good progress', 'Good', 'Positive',
       'Reading', 'Keep going'),
      ('${REPORT_INACTIVE_A}', '${SCHOOL_A}', '${INACTIVE_LEARNER_A}', '${CLASS_A}',
       '${TERM_A}', '${YEAR_A}', 'draft', 'Ama is hardworking', 'Very good',
       'Positive', 'Science', 'Keep it up, Ama');
  `);
});

afterAll(async () => {
  await db.close();
});

beforeEach(async () => {
  await actAsSystem(db);
  await db.exec(`
    update public.schools
      set read_only = false, learner_limit = null, subscription_status = 'active'
      where id in ('${SCHOOL_A}', '${SCHOOL_B}');

    truncate public.school_agreements;
    delete from public.school_retention_settings;
    delete from public.rate_limit_events;

    delete from storage.objects;
    insert into storage.objects (bucket_id, name) values
      ('school-assets', '${SCHOOL_A}/notice/a.pdf'),
      ('school-assets', '${SCHOOL_B}/notice/b.pdf');

    update public.learners set
      first_name = 'Ama', last_name = 'Owusu', gender = 'female',
      date_of_birth = '2015-03-02', residential_address = '1 Alpha Street',
      guardian_phone = '+233200000001', guardian_email = 'guardian.ama@example.org',
      student_email = 'ama.student@example.org',
      health_status = 'Asthma - inhaler kept in office', username = 'ama.owusu',
      auth_user_id = '${ERASE_USER_A}', portal_access_state = 'active',
      erased_at = null, erased_by = null
    where id = '${INACTIVE_LEARNER_A}';

    delete from public.learner_portal_credentials where learner_id = '${INACTIVE_LEARNER_A}';
    insert into public.learner_portal_credentials (
      school_id, learner_id, purpose, credential_hash, expires_at
    ) values (
      '${SCHOOL_A}', '${INACTIVE_LEARNER_A}', 'reset', repeat('a', 64), now() + interval '1 day'
    );

    update public.report_cards set
      teacher_remarks = 'Ama is hardworking', conduct = 'Very good',
      attitude = 'Positive', interest = 'Science', headmaster_remark = 'Keep it up, Ama'
    where id = '${REPORT_INACTIVE_A}';

    delete from public.audit_events
      where action in ('agreement.accepted', 'learner.personal_data_erased');
  `);
});

async function count(table: string, where = ""): Promise<number> {
  await actAsSystem(db);
  const result = await db.query<{ n: number }>(
    `select count(*)::int as n from ${table} ${where}`,
  );
  return result.rows[0]?.n ?? -1;
}

async function eraseInactiveLearner(): Promise<Record<string, unknown>> {
  const result = await db.query<{ result: Record<string, unknown> }>(
    `select public.erase_learner_personal_data($1, $2, 'Requested by guardian') as result`,
    [SCHOOL_A, INACTIVE_LEARNER_A],
  );
  return result.rows[0]?.result ?? {};
}

describe("cross-batch integration", () => {
  it("a read-only school cannot write, but can export, erase and accept agreements", async () => {
    await actAsSystem(db);
    await db.exec(`update public.schools set read_only = true where id = '${SCHOOL_A}'`);

    await actAsUser(db, OWNER_A);
    const flags = await db.query<{ manage: boolean; export: boolean; erase: boolean; read: boolean }>(
      `select
         public.has_school_permission('${SCHOOL_A}', 'school.manage') as manage,
         public.has_school_permission('${SCHOOL_A}', 'learner.export') as export,
         public.has_school_permission('${SCHOOL_A}', 'learner.erase') as erase,
         public.has_school_permission('${SCHOOL_A}', 'learner.read') as read`,
    );
    expect(flags.rows[0]).toEqual({
      manage: false,
      export: true,
      erase: true,
      read: true,
    });

    // A normal write is refused by the gate (no row updated).
    const write = await db.query(
      `update public.schools set name = 'Renamed School' where id = '${SCHOOL_A}'`,
    );
    expect(write.affectedRows ?? 0).toBe(0);

    // Approved data-rights actions still work.
    await db.query(`select public.accept_school_agreement('terms', '2026-12-21')`);
    expect(await count("public.school_agreements", `where school_id = '${SCHOOL_A}'`)).toBe(1);

    await actAsUser(db, OWNER_A);
    const erased = await eraseInactiveLearner();
    expect(erased.ok).toBe(true);
  });

  it("a learner limit blocks a new active learner but never blocks erasure", async () => {
    await actAsSystem(db);
    await db.exec(`update public.schools set learner_limit = 0 where id = '${SCHOOL_A}'`);

    await actAsUser(db, OWNER_A);
    await expect(
      db.query(
        `insert into public.learners (
           school_id, registration_number, first_name, last_name, gender,
           date_of_birth, residential_address, guardian_phone, username
         ) values (
           '${SCHOOL_A}', 'A-200', 'Limit', 'Test', 'male',
           '2014-01-01', '3 Alpha Street', '+233200000020', 'limit.test'
         )`,
      ),
    ).rejects.toThrow(/learner limit/i);

    // Erasure is an approved data-rights action and is not blocked.
    const erased = await eraseInactiveLearner();
    expect(erased.ok).toBe(true);
  });

  it("an erased learner's personal data is not readable anywhere", async () => {
    await actAsUser(db, OWNER_A);
    expect((await eraseInactiveLearner()).ok).toBe(true);

    await actAsSystem(db);
    const learner = await db.query<Record<string, unknown>>(
      `select first_name, last_name, guardian_email, student_email, health_status,
              auth_user_id, portal_access_state, erased_at
       from public.learners where id = '${INACTIVE_LEARNER_A}'`,
    );
    const row = learner.rows[0] ?? {};
    expect(row.first_name).toBe("Erased");
    expect(row.last_name).toBe("Learner");
    expect(row.guardian_email).toBeNull();
    expect(row.student_email).toBeNull();
    expect(row.health_status).toBeNull();
    expect(row.auth_user_id).toBeNull();
    expect(row.portal_access_state).toBe("none");
    expect(row.erased_at).not.toBeNull();

    // The old identifying values appear in no learner or report row.
    expect(
      await count(
        "public.learners",
        `where first_name = 'Ama' or guardian_email = 'guardian.ama@example.org'
           or student_email = 'ama.student@example.org'`,
      ),
    ).toBe(0);
    expect(
      await count(
        "public.report_cards",
        `where teacher_remarks is not null or headmaster_remark is not null`,
        ),
    ).toBe(1); // only the confirmed card for the active learner keeps remarks

    expect(
      await count(
        "public.learner_portal_credentials",
        `where learner_id = '${INACTIVE_LEARNER_A}'`,
      ),
    ).toBe(0);

    // The former portal account resolves to nothing.
    await actAsUser(db, ERASE_USER_A);
    const portal = await db.query(`select * from public.portal_resolve_learner()`);
    expect(portal.rows).toHaveLength(0);

    await actAsSystem(db);
    const audit = await db.query<{ details: unknown }>(
      `select details from public.audit_events where action = 'learner.personal_data_erased'`,
    );
    expect(audit.rows).toHaveLength(1);
    const details = JSON.stringify(audit.rows[0]?.details);
    expect(details).not.toContain("Ama");
    expect(details).not.toContain("Asthma");
  });

  it("a learner in a read-only school can still read their own confirmed report", async () => {
    await actAsSystem(db);
    await db.exec(`update public.schools set read_only = true where id = '${SCHOOL_A}'`);

    await actAsUser(db, LEARNER_USER_A);
    const reports = await db.query<{ report_id: string; term_name: string }>(
      `select report_id, term_name from public.portal_my_reports()`,
    );
    expect(reports.rows).toHaveLength(1);
    expect(reports.rows[0]?.report_id).toBe(REPORT_ACTIVE_A);
    expect(reports.rows[0]?.term_name).toBe("Term 1");

    const byTerm = await db.query<{ id: string | null }>(
      `select public.portal_my_report('${TERM_A}') as id`,
    );
    expect(byTerm.rows[0]?.id).toBe(REPORT_ACTIVE_A);
  });

  it("signed-in users cannot reach the rate-limit table or functions", async () => {
    await actAsUser(db, OWNER_A);
    await expect(
      db.query(`select count(*) from public.rate_limit_events`),
    ).rejects.toThrow(/permission denied/i);
    await expect(
      db.query(`select * from public.consume_rate_limit('key', 5, 60)`),
    ).rejects.toThrow(/permission denied/i);
    await expect(
      db.query(`select public.record_rate_limit_event('key')`),
    ).rejects.toThrow(/permission denied/i);
    await expect(
      db.query(`select * from public.count_rate_limit_events('key', 60)`),
    ).rejects.toThrow(/permission denied/i);
  });

  it("school A cannot read school B's licence, agreements, retention settings or files", async () => {
    // Both schools produce data.
    await actAsUser(db, OWNER_A);
    await db.query(`select public.accept_school_agreement('terms', '2026-12-21')`);
    await db.query(
      `insert into public.school_retention_settings (school_id, retention_months) values ('${SCHOOL_A}', 36)`,
    );

    await actAsUser(db, OWNER_B);
    await db.query(`select public.accept_school_agreement('terms', '2026-12-21')`);
    await db.query(
      `insert into public.school_retention_settings (school_id, retention_months) values ('${SCHOOL_B}', 24)`,
    );

    await actAsUser(db, OWNER_A);

    // Agreements and retention settings are filtered by RLS.
    const agreements = await db.query<{ school_id: string }>(
      `select school_id from public.school_agreements`,
    );
    expect(new Set(agreements.rows.map((r) => r.school_id))).toEqual(new Set([SCHOOL_A]));

    const retention = await db.query<{ school_id: string }>(
      `select school_id from public.school_retention_settings`,
    );
    expect(retention.rows.map((r) => r.school_id)).toEqual([SCHOOL_A]);

    // The schools row itself (which carries licence columns) is school-scoped.
    const otherSchool = await db.query(
      `select plan_name, learner_limit from public.schools where id = '${SCHOOL_B}'`,
    );
    expect(otherSchool.rows).toHaveLength(0);

    // The licence history table has no authenticated access at all.
    await expect(
      db.query(`select * from public.school_licences where school_id = '${SCHOOL_B}'`),
    ).rejects.toThrow(/permission denied/i);

    // Files: only objects under school A's folder are visible.
    const files = await db.query<{ name: string }>(`select name from storage.objects`);
    expect(files.rows).toHaveLength(1);
    expect(files.rows[0]?.name.startsWith(`${SCHOOL_A}/`)).toBe(true);

    // The trusted server key can see both schools' licence history.
    await actAsServiceRole(db);
    const licences = await db.query<{ school_id: string }>(
      `select school_id from public.school_licences
       where school_id in ('${SCHOOL_A}', '${SCHOOL_B}')`,
    );
    expect(new Set(licences.rows.map((r) => r.school_id))).toEqual(
      new Set([SCHOOL_A, SCHOOL_B]),
    );
  });
});
