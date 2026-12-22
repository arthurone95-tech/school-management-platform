import { describe, expect, it } from "vitest";

import { isReadOnlyLicence } from "@/lib/server/licensing";
import { normalizeCreateSchoolInput } from "@/lib/server/owner-console";

function daysFromToday(days: number): string {
  const date = new Date();
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

const VALID = {
  schoolName: "Alpha Basic School",
  schoolCode: "ALPHA2",
  ownerEmail: "owner@example.org",
  ownerFirstName: "Ama",
  ownerLastName: "Owusu",
  primaryPhone: "+233200000000",
  physicalAddress: "1 Alpha Street, Accra",
};

describe("normalizeCreateSchoolInput", () => {
  it("accepts a valid school and normalizes code and email", () => {
    const result = normalizeCreateSchoolInput({
      ...VALID,
      schoolCode: " alpha2 ",
      ownerEmail: " Owner@Example.ORG ",
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.schoolCode).toBe("ALPHA2");
    expect(result.value.ownerEmail).toBe("owner@example.org");
    expect(result.value.planName).toBe("pilot_free");
    expect(result.value.learnerLimit).toBeNull();
    expect(result.value.readOnly).toBe(false);
  });

  it("rejects an ambiguous school code containing banned characters", () => {
    for (const code of ["ALPHA0I", "ABC1", "ALPHA5S", "TOOS"]) {
      const result = normalizeCreateSchoolInput({ ...VALID, schoolCode: code });
      expect(result.ok).toBe(false);
    }
  });

  it("rejects an invalid owner email", () => {
    const result = normalizeCreateSchoolInput({ ...VALID, ownerEmail: "not-an-email" });
    expect(result.ok).toBe(false);
  });

  it("rejects a negative or fractional learner limit", () => {
    expect(normalizeCreateSchoolInput({ ...VALID, learnerLimit: -1 }).ok).toBe(false);
    expect(normalizeCreateSchoolInput({ ...VALID, learnerLimit: 1.5 }).ok).toBe(false);
    expect(normalizeCreateSchoolInput({ ...VALID, learnerLimit: 0 }).ok).toBe(true);
  });

  it("rejects an invalid expiry date", () => {
    const result = normalizeCreateSchoolInput({ ...VALID, licenceExpiresOn: "31-12-2026" });
    expect(result.ok).toBe(false);
  });

  it("requires the school telephone and location", () => {
    expect(normalizeCreateSchoolInput({ ...VALID, primaryPhone: "" }).ok).toBe(false);
    expect(normalizeCreateSchoolInput({ ...VALID, physicalAddress: "" }).ok).toBe(false);
  });

  it("rejects a non-object body", () => {
    expect(normalizeCreateSchoolInput(null).ok).toBe(false);
    expect(normalizeCreateSchoolInput("nope").ok).toBe(false);
  });
});

describe("isReadOnlyLicence", () => {
  const base = {
    planName: "pilot_free",
    learnerLimit: null,
    subscriptionStatus: "active",
    licenceExpiresOn: null,
    readOnly: false,
  };

  it("is writable for an active, unexpired licence", () => {
    expect(isReadOnlyLicence({ ...base, licenceExpiresOn: daysFromToday(30) })).toBe(false);
    expect(isReadOnlyLicence({ ...base, subscriptionStatus: "grace" })).toBe(false);
  });

  it("is read-only when explicitly flagged", () => {
    expect(isReadOnlyLicence({ ...base, readOnly: true })).toBe(true);
  });

  it("is read-only for expired, suspended or cancelled subscriptions", () => {
    for (const subscriptionStatus of ["expired", "suspended", "cancelled"]) {
      expect(isReadOnlyLicence({ ...base, subscriptionStatus })).toBe(true);
    }
  });

  it("is read-only when the licence expiry date has passed", () => {
    expect(isReadOnlyLicence({ ...base, licenceExpiresOn: daysFromToday(-1) })).toBe(true);
  });
});
