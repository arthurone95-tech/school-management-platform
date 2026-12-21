import type { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import {
  actAsAnonymous,
  actAsServiceRole,
  actAsSystem,
  actAsUser,
  createTestDatabase,
} from "./harness";

/**
 * Verifies migration `20261221000001_rate_limit`: the rate-limit table is
 * unreachable for tenant roles, the SECURITY DEFINER function is callable only
 * by service_role, the window/limit arithmetic works and separate keys never
 * interfere.
 */

const USER_A = "aaaaaaaa-0000-4000-8000-000000000001";
const MEMBER_A = "aaaaaaaa-3333-4000-8000-000000000001";
const SCHOOL_A = "11111111-1111-4111-8111-111111111111";

let db: PGlite;

beforeAll(async () => {
  db = await createTestDatabase();
  await db.exec(`
    insert into public.schools (id, name, code)
    values ('${SCHOOL_A}', 'Alpha Basic School', 'ALPHA01');
    insert into auth.users (id) values ('${USER_A}');
    insert into public.school_members (id, school_id, user_id, role, status)
    values ('${MEMBER_A}', '${SCHOOL_A}', '${USER_A}', 'school_administrator', 'active');
  `);
});

afterAll(async () => {
  await db.close();
});

beforeEach(async () => {
  await actAsSystem(db);
  await db.query(`delete from public.rate_limit_events`);
});

describe("grants and RLS", () => {
  it("hides the table from anon and authenticated", async () => {
    await actAsAnonymous(db);
    await expect(
      db.query(`select * from public.rate_limit_events`),
    ).rejects.toThrow(/permission denied/i);

    await actAsUser(db, USER_A);
    await expect(
      db.query(`select * from public.rate_limit_events`),
    ).rejects.toThrow(/permission denied/i);
  });

  it("does not let anon or authenticated call the function", async () => {
    await actAsAnonymous(db);
    await expect(
      db.query(`select * from public.consume_rate_limit('k', 1, 60)`),
    ).rejects.toThrow(/permission denied/i);

    await actAsUser(db, USER_A);
    await expect(
      db.query(`select * from public.consume_rate_limit('k', 1, 60)`),
    ).rejects.toThrow(/permission denied/i);
  });

  it("lets service_role use the function", async () => {
    await actAsServiceRole(db);
    const result = await db.query<{ allowed: boolean }>(
      `select allowed from public.consume_rate_limit('service-key', 2, 60)`,
    );
    expect(result.rows[0]?.allowed).toBe(true);
  });
});

describe("limit and window behaviour", () => {
  it("allows up to the limit and then blocks with a retry hint", async () => {
    await actAsServiceRole(db);

    for (let i = 0; i < 3; i += 1) {
      const result = await db.query<{ allowed: boolean }>(
        `select allowed from public.consume_rate_limit('limit-key', 3, 60)`,
      );
      expect(result.rows[0]?.allowed).toBe(true);
    }

    const blocked = await db.query<{
      allowed: boolean;
      retry_after_seconds: number;
    }>(
      `select allowed, retry_after_seconds
       from public.consume_rate_limit('limit-key', 3, 60)`,
    );
    expect(blocked.rows[0]?.allowed).toBe(false);
    expect(blocked.rows[0]?.retry_after_seconds).toBeGreaterThan(0);
  });

  it("keeps two keys independent", async () => {
    await actAsServiceRole(db);
    await db.query(`select * from public.consume_rate_limit('key-a', 1, 60)`);
    const blockedA = await db.query<{ allowed: boolean }>(
      `select allowed from public.consume_rate_limit('key-a', 1, 60)`,
    );
    expect(blockedA.rows[0]?.allowed).toBe(false);

    const firstB = await db.query<{ allowed: boolean }>(
      `select allowed from public.consume_rate_limit('key-b', 1, 60)`,
    );
    expect(firstB.rows[0]?.allowed).toBe(true);
  });

  it("ignores events older than the window", async () => {
    await actAsSystem(db);
    await db.query(
      `insert into public.rate_limit_events (key_hash, created_at)
       values ('old-key', now() - interval '2 hours')`,
    );

    await actAsServiceRole(db);
    const result = await db.query<{ allowed: boolean }>(
      `select allowed from public.consume_rate_limit('old-key', 1, 60)`,
    );
    expect(result.rows[0]?.allowed).toBe(true);
  });

  it("purges events older than the requested age", async () => {
    await actAsSystem(db);
    await db.query(
      `insert into public.rate_limit_events (key_hash, created_at)
       values ('stale', now() - interval '3 days'), ('fresh', now())`,
    );

    await actAsServiceRole(db);
    const purged = await db.query<{ purge_rate_limit_events: number }>(
      `select public.purge_rate_limit_events(86400)`,
    );
    expect(purged.rows[0]?.purge_rate_limit_events).toBe(1);

    await actAsSystem(db);
    const remaining = await db.query<{ key_hash: string }>(
      `select key_hash from public.rate_limit_events order by key_hash`,
    );
    expect(remaining.rows.map((row) => row.key_hash)).toEqual(["fresh"]);
  });
});
