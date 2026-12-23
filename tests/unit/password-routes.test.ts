import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Route-level proof that every place a password is set enforces the shared
 * policy before touching Supabase Auth (Batch 1, Task 1).
 */

const mocks = vi.hoisted(() => ({
  consumeRateLimit: vi.fn(async () => ({ allowed: true, retryAfterSeconds: 0 })),
  progressiveLockoutRetryAfter: vi.fn(async () => 0),
  recordRateLimitEvent: vi.fn(async () => {}),
  applyPortalCredential: vi.fn(async () => ({ ok: true, purpose: "activation" as const })),
  acceptStaffInvitation: vi.fn(async () => ({ ok: true, email: "a@b.c", role: "teacher" })),
  previewStaffInvitation: vi.fn(async () => ({ email: "a@b.c", role: "teacher", expiresAt: "", schoolName: null })),
  loadStaffContext: vi.fn(async () => ({
    userId: "u1",
    schoolId: "s1",
    schoolName: "School",
    email: "staff@example.com",
    role: "teacher",
    hasPermission: async () => true,
  })),
  signInWithPassword: vi.fn(async () => ({ error: null })),
  signOut: vi.fn(async () => ({ error: null })),
  updateUserById: vi.fn(async () => ({ error: null })),
  getUser: vi.fn(async () => ({
    data: { user: { id: "u1", email: "staff@example.com" } },
    error: null,
  })),
}));

vi.mock("@/lib/security/rate-limit", () => ({
  clientAddressFromHeaders: () => "203.0.113.7",
  hashRateLimitKey: (parts: string[]) => parts.join(":"),
  consumeRateLimit: mocks.consumeRateLimit,
  progressiveLockoutRetryAfter: mocks.progressiveLockoutRetryAfter,
  recordRateLimitEvent: mocks.recordRateLimitEvent,
  retryAfterMessage: () => "Too many attempts.",
  RATE_LIMITS: {
    signInPerIp: { limit: 10, windowSeconds: 600 },
    signInPerAccount: { limit: 5, windowSeconds: 900 },
    activationPerIp: { limit: 10, windowSeconds: 600 },
    invitationPerIp: { limit: 10, windowSeconds: 600 },
    passwordChangePerIp: { limit: 10, windowSeconds: 600 },
    passwordChangePerAccount: { limit: 5, windowSeconds: 900 },
    reportPerIp: { limit: 10, windowSeconds: 600 },
  },
}));

vi.mock("@/lib/server/portal-accounts", () => ({
  applyPortalCredential: mocks.applyPortalCredential,
}));

vi.mock("@/lib/server/staff-invitations", () => ({
  acceptStaffInvitation: mocks.acceptStaffInvitation,
  previewStaffInvitation: mocks.previewStaffInvitation,
}));

vi.mock("@/lib/server/staff-context", () => ({
  loadStaffContext: mocks.loadStaffContext,
}));

vi.mock("@/lib/supabase/server", () => ({
  createSupabaseServerClient: vi.fn(async () => ({
    auth: {
      getUser: mocks.getUser,
      signInWithPassword: mocks.signInWithPassword,
      signOut: mocks.signOut,
    },
  })),
}));

vi.mock("@/lib/supabase/admin", () => ({
  createSupabaseAdminClient: vi.fn(() => {
    const chain = {
      select: () => chain,
      eq: () => chain,
      maybeSingle: async () => ({
        data: {
          id: "l1",
          school_id: "s1",
          username: "ama",
          auth_user_id: "u1",
          portal_access_state: "active",
          status: "active",
          schools: { code: "ALPHA01" },
        },
        error: null,
      }),
    };
    return {
      from: () => chain,
      auth: { admin: { updateUserById: mocks.updateUserById } },
    };
  }),
}));

import { POST as portalActivate } from "@/app/api/portal/activate/route";
import { POST as invitationAccept } from "@/app/api/staff/invitations/accept/route";
import { POST as staffPasswordChange } from "@/app/api/staff/account/password/route";
import { POST as portalPasswordChange } from "@/app/api/portal/account/password/route";

const TOKEN = "a".repeat(64);
const CODE = "ABCDEFGHJKMNPQRT";

function post(body: unknown): NextRequest {
  return new NextRequest("http://localhost/api/test", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.consumeRateLimit.mockResolvedValue({ allowed: true, retryAfterSeconds: 0 });
  mocks.progressiveLockoutRetryAfter.mockResolvedValue(0);
});

describe("portal activation route", () => {
  it("rejects a short password without applying it", async () => {
    const response = await portalActivate(
      post({ code: CODE, newPassword: "short", confirmPassword: "short" }),
    );
    expect(response.status).toBe(400);
    expect(mocks.applyPortalCredential).not.toHaveBeenCalled();
  });

  it("rejects a common password without applying it", async () => {
    const response = await portalActivate(
      post({ code: CODE, newPassword: "password123", confirmPassword: "password123" }),
    );
    expect(response.status).toBe(400);
    expect(mocks.applyPortalCredential).not.toHaveBeenCalled();
  });

  it("applies a valid password", async () => {
    const response = await portalActivate(
      post({ code: CODE, newPassword: "QuietRiver42", confirmPassword: "QuietRiver42" }),
    );
    expect(response.status).toBe(200);
    expect(mocks.applyPortalCredential).toHaveBeenCalledTimes(1);
  });
});

describe("staff invitation accept route", () => {
  it("rejects a 9-character password without accepting the invitation", async () => {
    const response = await invitationAccept(
      post({ token: TOKEN, password: "Sunrise42" }),
    );
    expect(response.status).toBe(400);
    expect(mocks.acceptStaffInvitation).not.toHaveBeenCalled();
  });

  it("accepts a valid staff password", async () => {
    const response = await invitationAccept(
      post({ token: TOKEN, password: "Sunrise42!" }),
    );
    expect(response.status).toBe(200);
    expect(mocks.acceptStaffInvitation).toHaveBeenCalledTimes(1);
  });
});

describe("staff password change route", () => {
  it("rejects a common new password without updating Auth", async () => {
    const response = await staffPasswordChange(
      post({
        currentPassword: "OldPassword1!",
        newPassword: "password123",
        confirmPassword: "password123",
      }),
    );
    expect(response.status).toBe(400);
    expect(mocks.updateUserById).not.toHaveBeenCalled();
  });

  it("rejects a new password containing the staff email", async () => {
    const response = await staffPasswordChange(
      post({
        currentPassword: "OldPassword1!",
        newPassword: "staff@example.com1",
        confirmPassword: "staff@example.com1",
      }),
    );
    expect(response.status).toBe(400);
    expect(mocks.updateUserById).not.toHaveBeenCalled();
  });

  it("updates Auth for a valid new password", async () => {
    const response = await staffPasswordChange(
      post({
        currentPassword: "OldPassword1!",
        newPassword: "QuietRiver42",
        confirmPassword: "QuietRiver42",
      }),
    );
    expect(response.status).toBe(200);
    expect(mocks.updateUserById).toHaveBeenCalledWith("u1", {
      password: "QuietRiver42",
    });
    expect(mocks.signOut).toHaveBeenCalledWith({ scope: "others" });
  });
});

describe("portal password change route", () => {
  it("rejects a short new password without updating Auth", async () => {
    const response = await portalPasswordChange(
      post({
        currentPassword: "OldPassword1!",
        newPassword: "short",
        confirmPassword: "short",
      }),
    );
    expect(response.status).toBe(400);
    expect(mocks.updateUserById).not.toHaveBeenCalled();
  });

  it("updates Auth for a valid new password", async () => {
    const response = await portalPasswordChange(
      post({
        currentPassword: "OldPassword1!",
        newPassword: "QuietRiver42",
        confirmPassword: "QuietRiver42",
      }),
    );
    expect(response.status).toBe(200);
    expect(mocks.updateUserById).toHaveBeenCalledWith("u1", {
      password: "QuietRiver42",
    });
    expect(mocks.signOut).toHaveBeenCalledWith({ scope: "others" });
  });
});
