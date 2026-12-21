import { describe, expect, it } from "vitest";

import { PASSWORD_MAX_LENGTH } from "@/lib/portal/requests";

import {
  canAssignStaffRole,
  canManageStaffMembership,
  EMAIL_MAX_LENGTH,
  INVITATION_INVALID_MESSAGE,
  isStaffRole,
  parseStaffInvitationAcceptInput,
  parseStaffInvitationRevokeInput,
  parseStaffInvitationTokenInput,
  parseStaffInviteInput,
  parseStaffSignInInput,
} from "./requests";

describe("parseStaffSignInInput", () => {
  it("normalises the email and accepts a valid password", () => {
    const result = parseStaffSignInInput({
      email: "  Ama.Mensah@Example.COM ",
      password: "correct horse",
    });

    expect(result).toEqual({
      ok: true,
      value: { email: "ama.mensah@example.com", password: "correct horse" },
    });
  });

  it("rejects a request that is not an object", () => {
    expect(parseStaffSignInInput("nope").ok).toBe(false);
  });

  it("asks for both fields when one is missing", () => {
    const result = parseStaffSignInInput({ email: "a@example.com" });
    expect(result).toEqual({
      ok: false,
      message: "Enter your email and password.",
    });
  });

  it("uses the uniform failure message for an invalid email or empty password", () => {
    const badEmail = parseStaffSignInInput({
      email: "not-an-email",
      password: "correct horse",
    });
    expect(badEmail).toEqual({
      ok: false,
      message: "Email or password is incorrect.",
    });

    const emptyPassword = parseStaffSignInInput({
      email: "a@example.com",
      password: "",
    });
    expect(emptyPassword.ok).toBe(false);
    expect(emptyPassword).toEqual({
      ok: false,
      message: "Email or password is incorrect.",
    });
  });

  it("rejects an over-long password", () => {
    const result = parseStaffSignInInput({
      email: "a@example.com",
      password: "x".repeat(PASSWORD_MAX_LENGTH + 1),
    });
    expect(result.ok).toBe(false);
  });
});

describe("parseStaffInviteInput", () => {
  it("accepts the D-021 school staff roles", () => {
    for (const role of ["school_administrator", "teacher"]) {
      const result = parseStaffInviteInput({
        email: "Ama@Example.com",
        role,
        firstName: "Ama",
        lastName: "Mensah",
        gender: "female",
        qualification: "Bachelor's Degree",
        qualificationOther: null,
        phone: "0200000000",
        residentialAddress: "Accra",
        classId: null,
        subjectIds: [],
      });
      expect(result.ok).toBe(true);
    }
  });

  it("still accepts the D-025 email-and-role-only invitation contract", () => {
    const result = parseStaffInviteInput({
      email: "teacher@example.com",
      role: "teacher",
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.firstName).toBeNull();
    expect(result.value.qualification).toBeNull();
  });

  it("rejects a role outside the invitable staff set", () => {
    for (const role of ["platform_owner", "school_owner"]) {
      const result = parseStaffInviteInput({
        email: "ama@example.com",
        role,
      });
      expect(result).toEqual({
        ok: false,
        message: "Choose a valid staff role.",
      });
    }
  });

  it("rejects an invalid email", () => {
    const result = parseStaffInviteInput({
      email: "ama",
      role: "teacher",
    });
    expect(result).toEqual({
      ok: false,
      message: "Enter a valid email address.",
    });
  });

  it("rejects an over-long email", () => {
    const result = parseStaffInviteInput({
      email: `${"a".repeat(EMAIL_MAX_LENGTH)}@example.com`,
      role: "teacher",
    });
    expect(result.ok).toBe(false);
  });

  it("asks for both fields when one is missing", () => {
    const result = parseStaffInviteInput({ role: "teacher" });
    expect(result.ok).toBe(false);
  });
});

describe("staff role management rules", () => {
  const memberManager = {
    callerRole: "school_administrator",
    canManageMembers: true,
    canManageOwnership: false,
  };
  const owner = {
    callerRole: "school_owner",
    canManageMembers: true,
    canManageOwnership: true,
  };

  it("recognises the owner as a staff role but not an invitable role", () => {
    expect(isStaffRole("school_owner")).toBe(true);
    expect(parseStaffInviteInput({ email: "a@example.com", role: "school_owner" }).ok).toBe(false);
  });

  it("allows only owners to invite administrators", () => {
    expect(canAssignStaffRole(memberManager, "teacher")).toBe(true);
    expect(canAssignStaffRole(memberManager, "school_administrator")).toBe(false);
    expect(canAssignStaffRole(owner, "school_administrator")).toBe(true);
    expect(canAssignStaffRole(owner, "school_owner")).toBe(false);
  });

  it("protects the owner account from status and role management", () => {
    const target = {
      ...owner,
      targetRole: "school_owner",
      isTargetSchoolOwnerAccount: true,
    };
    expect(canManageStaffMembership(target)).toBe(false);
  });

  it("lets administrators manage teachers and owners manage administrators", () => {
    expect(
      canManageStaffMembership({
        ...memberManager,
        targetRole: "teacher",
        isTargetSchoolOwnerAccount: false,
      }),
    ).toBe(true);
    expect(
      canManageStaffMembership({
        ...memberManager,
        targetRole: "school_administrator",
        isTargetSchoolOwnerAccount: false,
      }),
    ).toBe(false);
    expect(
      canManageStaffMembership({
        ...owner,
        targetRole: "school_administrator",
        isTargetSchoolOwnerAccount: false,
      }),
    ).toBe(true);
  });
});

const VALID_TOKEN = "a".repeat(64);
const INVITATION_ID = "123e4567-e89b-12d3-a456-426614174000";

describe("parseStaffInvitationTokenInput", () => {
  it("accepts a well-formed token", () => {
    expect(parseStaffInvitationTokenInput({ token: VALID_TOKEN })).toEqual({
      ok: true,
      value: { token: VALID_TOKEN },
    });
  });

  it("rejects a malformed or missing token with the uniform message", () => {
    expect(parseStaffInvitationTokenInput({ token: "short" })).toEqual({
      ok: false,
      message: INVITATION_INVALID_MESSAGE,
    });
    expect(parseStaffInvitationTokenInput({})).toEqual({
      ok: false,
      message: INVITATION_INVALID_MESSAGE,
    });
    expect(parseStaffInvitationTokenInput("nope")).toEqual({
      ok: false,
      message: INVITATION_INVALID_MESSAGE,
    });
  });
});

describe("parseStaffInvitationAcceptInput", () => {
  it("accepts a valid token and password", () => {
    expect(
      parseStaffInvitationAcceptInput({
        token: VALID_TOKEN,
        password: "correct horse",
      }),
    ).toEqual({
      ok: true,
      value: { token: VALID_TOKEN, password: "correct horse" },
    });
  });

  it("rejects a short password", () => {
    expect(
      parseStaffInvitationAcceptInput({
        token: VALID_TOKEN,
        password: "short",
      }),
    ).toEqual({
      ok: false,
      message: "Your password must be at least 10 characters.",
    });
  });

  it("rejects a common password", () => {
    expect(
      parseStaffInvitationAcceptInput({
        token: VALID_TOKEN,
        password: "password123",
      }),
    ).toEqual({
      ok: false,
      message: "That password is too common. Please choose a different one.",
    });
  });

  it("rejects an over-long password", () => {
    expect(
      parseStaffInvitationAcceptInput({
        token: VALID_TOKEN,
        password: "x".repeat(PASSWORD_MAX_LENGTH + 1),
      }),
    ).toEqual({
      ok: false,
      message: "Your password must be 128 characters or fewer.",
    });
  });

  it("rejects a malformed token before checking the password", () => {
    expect(
      parseStaffInvitationAcceptInput({
        token: "bad",
        password: "correct horse",
      }),
    ).toEqual({ ok: false, message: INVITATION_INVALID_MESSAGE });
  });
});

describe("parseStaffInvitationRevokeInput", () => {
  it("accepts a UUID invitation id", () => {
    expect(
      parseStaffInvitationRevokeInput({ invitationId: INVITATION_ID }),
    ).toEqual({
      ok: true,
      value: { invitationId: INVITATION_ID },
    });
  });

  it("rejects a non-UUID or missing id", () => {
    expect(
      parseStaffInvitationRevokeInput({ invitationId: "not-a-uuid" }),
    ).toEqual({
      ok: false,
      message: "Invalid request body.",
    });
    expect(parseStaffInvitationRevokeInput({})).toEqual({
      ok: false,
      message: "Invalid request body.",
    });
  });
});
