import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  allowed: false as boolean | null,
  updates: [] as Array<Record<string, unknown>>,
  notFoundCalls: 0,
}));

function queryResult() {
  const chain = {
    select: () => chain,
    order: () => Promise.resolve({ data: [] }),
    update: (payload: Record<string, unknown>) => {
      state.updates.push(payload);
      return chain;
    },
    eq: () => chain,
    upsert: () => Promise.resolve({ error: null }),
  };
  return chain;
}

vi.mock("next/navigation", () => ({
  notFound: vi.fn(() => {
    state.notFoundCalls += 1;
    throw new Error("404");
  }),
  redirect: vi.fn(),
}));

vi.mock("next/server", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/server")>()),
  connection: vi.fn(async () => {}),
}));

vi.mock("@/lib/server/staff-context", () => ({
  loadStaffContext: vi.fn(async () => ({
    schoolId: "school-1",
    schoolName: "Test School",
    email: "admin@example.com",
    role: "school_administrator",
    userId: "user-1",
    hasPermission: vi.fn(async () => true),
  })),
}));

vi.mock("@/app/dashboard/school/assessment/assessment-client", () => ({
  AssessmentClient: () => null,
}));

vi.mock("@/lib/supabase/server", () => ({
  createSupabaseServerClient: vi.fn(async () => ({
    from: vi.fn(() => queryResult()),
  })),
}));

vi.mock("@/lib/server/school-access", () => ({
  resolveSchoolAccess: vi.fn(async () => ({
    ok: true,
    userId: "user-1",
    schoolId: "school-1",
    role: "school_administrator",
  })),
}));

vi.mock("@/lib/server/assessment-mode", () => ({
  isCustomAssessmentAllowed: vi.fn(async () => state.allowed),
  getAssessmentModeState: vi.fn(async () => ({
    mode: "ges_standard",
    configured: true,
    customAllowed: state.allowed === true,
  })),
}));

import { POST as postAssessmentMode } from "@/app/api/staff/school/assessment-mode/route";
import { GET as getFramework, POST as postFramework } from "@/app/api/staff/school/framework/route";
import {
  GET as getFrameworkActivate,
  POST as postFrameworkActivate,
} from "@/app/api/staff/school/framework/activate/route";
import { AssessmentGate } from "@/app/dashboard/school/assessment/assessment-gate";

function modeRequest(mode: string): NextRequest {
  return new NextRequest("http://localhost/api/staff/school/assessment-mode", {
    method: "POST",
    body: JSON.stringify({ mode }),
  });
}

function frameworkRequest(): NextRequest {
  return new NextRequest("http://localhost/api/staff/school/framework", {
    method: "POST",
    body: JSON.stringify({ config: { components: [], bands: [] } }),
  });
}

describe("custom assessment pause at the API boundary", () => {
  beforeEach(() => {
    state.allowed = false;
    state.updates = [];
    state.notFoundCalls = 0;
  });

  it("rejects custom and hides framework routes when the school is not allowed", async () => {
    const modeResponse = await postAssessmentMode(modeRequest("custom"));
    expect(modeResponse.status).toBe(400);
    expect(await modeResponse.json()).toMatchObject({
      ok: false,
      error: expect.stringContaining("Custom assessment is paused"),
    });

    expect((await getFramework()).status).toBe(404);
    expect((await getFrameworkActivate()).status).toBe(404);
    expect((await postFramework(frameworkRequest())).status).toBe(404);
    expect((await postFrameworkActivate(frameworkRequest())).status).toBe(404);
    await expect(AssessmentGate()).rejects.toThrow("404");
    expect(state.notFoundCalls).toBe(1);
  });

  it("accepts custom and exposes framework routes for an allowed school", async () => {
    state.allowed = true;
    const modeResponse = await postAssessmentMode(modeRequest("custom"));
    expect(modeResponse.status).toBe(200);
    expect(await modeResponse.json()).toEqual({
      ok: true,
      mode: "custom",
      configured: true,
    });
    expect(state.updates).toHaveLength(1);
    expect((await getFramework()).status).toBe(200);
    expect((await getFrameworkActivate()).status).toBe(200);
    expect((await postFramework(frameworkRequest())).status).toBe(200);
    expect((await postFrameworkActivate(frameworkRequest())).status).toBe(200);
  });
});
