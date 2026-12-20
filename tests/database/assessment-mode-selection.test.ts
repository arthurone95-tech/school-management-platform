import type { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { actAsServiceRole, createTestDatabase } from "./harness";

/**
 * Verifies `20261209000002_assessment_mode_selection.sql`.
 *
 * The safe GES default must remain in place for result calculations, while the
 * nullable timestamp is the only signal that an administrator actually chose a
 * framework. The dashboard setup prompt relies on that distinction.
 */

const SCHOOL = "11111111-1111-4111-8111-111111111111";

let db: PGlite;

beforeAll(async () => {
  db = await createTestDatabase();
  await db.exec(`
    insert into public.schools (id, name, code)
    values ('${SCHOOL}', 'Setup School', 'ALPHA01');
  `);
});

afterAll(async () => {
  await db.close();
});

async function readState(): Promise<{
  mode: string;
  selectedAt: string | null;
}> {
  const result = await db.query<{ mode: string; selected_at: string | null }>(`
    select
      assessment_mode as mode,
      assessment_mode_selected_at::text as selected_at
    from public.schools
    where id = '${SCHOOL}';
  `);
  const row = result.rows[0];
  if (!row) throw new Error("The school row is missing.");
  return { mode: row.mode, selectedAt: row.selected_at };
}

describe("assessment framework selection", () => {
  it("starts unselected while keeping the safe GES default", async () => {
    await expect(readState()).resolves.toEqual({
      mode: "ges_standard",
      selectedAt: null,
    });
  });

  it("records the moment an administrator explicitly chooses", async () => {
    // The custom framework is now paused. The platform-owner service-role
    // switch must be set before a test can choose custom mode.
    await actAsServiceRole(db);
    await db.exec(`
      update public.schools
      set custom_assessment_allowed = true
      where id = '${SCHOOL}';
    `);
    await db.exec(`
      update public.schools
      set assessment_mode = 'custom',
          assessment_mode_selected_at = '2026-12-09T10:00:00Z'
      where id = '${SCHOOL}';
    `);

    const state = await readState();
    expect(state.mode).toBe("custom");
    expect(state.selectedAt).not.toBeNull();
  });
});
