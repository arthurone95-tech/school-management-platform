import type { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { actAsServiceRole, actAsSystem, createTestDatabase } from "./harness";

/**
 * Proves the single-use and expiry guards behind learner activation codes and
 * staff invitation links (Batch 1, Task 3).
 *
 * The application claims a credential with one conditional UPDATE ... RETURNING
 * (see `src/lib/server/portal-accounts.ts` and `staff-invitations.ts`). These
 * tests run exactly that predicate against the database: the first claim wins,
 * a second claim returns nothing, and an expired or revoked credential can
 * never be claimed.
 */

const SCHOOL_A = "11111111-1111-4111-8111-111111111111";
const SCHOOL_B = "22222222-2222-4222-8222-222222222222";
const STAFF_USER = "aaaaaaaa-0000-4000-8000-000000000001";
const MEMBER = "aaaaaaaa-3333-4000-8000-000000000001";
const LEARNER_A = "aaaaaaaa-8888-4000-8000-000000000001";
const LEARNER_B = "bbbbbbbb-8888-4000-8000-000000000001";

let db: PGlite;

async function claimLearnerCredential(hash: string): Promise<number> {
  const result = await db.query(
    `update public.learner_portal_credentials
        set used_at = now()
      where credential_hash = '${hash}'
        and used_at is null
        and revoked_at is null
        and expires_at > now()
      returning id`,
  );
  return result.rows.length;
}

async function claimInvitation(hash: string): Promise<number> {
  const result = await db.query(
    `update public.staff_invitations
        set accepted_at = now()
      where credential_hash = '${hash}'
        and accepted_at is null
        and revoked_at is null
        and expires_at > now()
      returning id`,
  );
  return result.rows.length;
}

beforeAll(async () => {
  db = await createTestDatabase();
  await db.exec(`
    insert into public.schools (id, name, code) values
      ('${SCHOOL_A}', 'Alpha Basic School', 'ALPHA01'),
      ('${SCHOOL_B}', 'Brave Basic School', 'BRAVE12');

    insert into auth.users (id) values ('${STAFF_USER}');
    insert into public.school_members (id, school_id, user_id, role, status)
    values ('${MEMBER}', '${SCHOOL_A}', '${STAFF_USER}', 'teacher', 'active');

    insert into public.learners
      (id, school_id, registration_number, first_name, last_name, gender,
       date_of_birth, residential_address, guardian_phone, username)
    values
      ('${LEARNER_A}', '${SCHOOL_A}', 'A1', 'Ama', 'Bello', 'female',
       '2016-05-04', 'Plot 3', '0240000001', 'ama'),
      ('${LEARNER_B}', '${SCHOOL_B}', 'B1', 'Yaa', 'Boateng', 'female',
       '2016-01-30', 'Plot 9', '0240000004', 'yaa');
  `);
});

afterAll(async () => {
  await db.close();
});

beforeEach(async () => {
  await actAsSystem(db);
  await db.query(`delete from public.learner_portal_credentials`);
  await db.query(`delete from public.staff_invitations`);
});

describe("learner activation codes", () => {
  it("can be claimed only once", async () => {
    await actAsServiceRole(db);
    await db.query(
      `insert into public.learner_portal_credentials
         (school_id, learner_id, purpose, credential_hash, expires_at)
       values ('${SCHOOL_A}', '${LEARNER_A}', 'activation', repeat('ab', 32),
               now() + interval '72 hours')`,
    );

    expect(await claimLearnerCredential("ab".repeat(32))).toBe(1);
    expect(await claimLearnerCredential("ab".repeat(32))).toBe(0);
  });

  // Expiry is enforced twice: the schema refuses an already-expired row, and
  // the claim predicate also requires expires_at > now() (time-based expiry
  // cannot be simulated without controlling the clock, so the schema half is
  // asserted here and the predicate is asserted on a live credential above).

  it("refuses to store a credential that is already expired", async () => {
    await actAsServiceRole(db);
    await expect(
      db.query(
        `insert into public.learner_portal_credentials
           (school_id, learner_id, purpose, credential_hash, expires_at)
         values ('${SCHOOL_B}', '${LEARNER_B}', 'activation', repeat('99', 32),
                 now() - interval '1 minute')`,
      ),
    ).rejects.toThrow(/credentials_expiry_check|check constraint/i);
  });

  it("cannot be claimed after revocation", async () => {
    await actAsServiceRole(db);
    await db.query(
      `insert into public.learner_portal_credentials
         (school_id, learner_id, purpose, credential_hash, expires_at, revoked_at)
       values ('${SCHOOL_A}', '${LEARNER_A}', 'reset', repeat('ef', 32),
               now() + interval '72 hours', now())`,
    );

    expect(await claimLearnerCredential("ef".repeat(32))).toBe(0);
  });
});

describe("staff invitation links", () => {
  it("can be accepted only once", async () => {
    await actAsServiceRole(db);
    await db.query(
      `insert into public.staff_invitations
         (school_id, membership_id, user_id, email, role, credential_hash, expires_at)
       values ('${SCHOOL_A}', '${MEMBER}', '${STAFF_USER}', 'invited@example.com',
               'teacher', repeat('12', 32), now() + interval '72 hours')`,
    );

    expect(await claimInvitation("12".repeat(32))).toBe(1);
    expect(await claimInvitation("12".repeat(32))).toBe(0);
  });

  it("refuses to store an invitation that is already expired", async () => {
    await actAsServiceRole(db);
    await expect(
      db.query(
        `insert into public.staff_invitations
           (school_id, membership_id, user_id, email, role, credential_hash, expires_at)
         values ('${SCHOOL_A}', '${MEMBER}', '${STAFF_USER}', 'expired@example.com',
                 'teacher', repeat('34', 32), now() - interval '1 minute')`,
      ),
    ).rejects.toThrow(/staff_invitations_expiry_check|check constraint/i);
  });

  it("cannot be accepted after revocation", async () => {
    await actAsServiceRole(db);
    await db.query(
      `insert into public.staff_invitations
         (school_id, membership_id, user_id, email, role, credential_hash, expires_at, revoked_at)
       values ('${SCHOOL_A}', '${MEMBER}', '${STAFF_USER}', 'revoked@example.com',
               'teacher', repeat('56', 32), now() + interval '72 hours', now())`,
    );

    expect(await claimInvitation("56".repeat(32))).toBe(0);
  });
});
