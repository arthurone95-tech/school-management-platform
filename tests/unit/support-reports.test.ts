import { afterEach, describe, expect, it, vi } from "vitest";

import { sendSupportReportEmail } from "@/lib/server/email";
import { parseSupportReportInput } from "@/lib/server/support-reports";
import { resolveSupportContact } from "@/lib/support/contact";

const VALID = {
  issue: "  The examinations form refuses to save a term.  ",
  affectedPage: "  Academics > Examinations  ",
};

const EMAIL_REPORT = {
  schoolName: "Alpha Basic School",
  schoolId: "11111111-1111-4111-8111-111111111111",
  reporterEmail: "admin.alpha@example.com",
  reporterId: "aaaaaaaa-0000-4000-8000-000000000001",
  issue: "The examinations form refuses to save a term.",
  affectedPage: "Academics > Examinations",
  submittedAt: "2026-12-11T10:00:00.000Z",
};

afterEach(() => {
  vi.unstubAllGlobals();
  delete process.env.RESEND_API_KEY;
  delete process.env.REPORT_EMAIL;
  delete process.env.REPORT_FROM_EMAIL;
  delete process.env.SUPPORT_EMAIL;
  delete process.env.SUPPORT_PHONE;
  delete process.env.SUPPORT_WHATSAPP;
});

describe("parseSupportReportInput", () => {
  it("trims and accepts a valid report", () => {
    expect(parseSupportReportInput(VALID)).toEqual({
      ok: true,
      value: {
        issue: "The examinations form refuses to save a term.",
        affectedPage: "Academics > Examinations",
      },
    });
  });

  it("ignores client-supplied identifiers and a browser name", () => {
    const parsed = parseSupportReportInput({
      ...VALID,
      schoolId: "22222222-2222-4222-8222-222222222222",
      createdBy: "bbbbbbbb-0000-4000-8000-000000000001",
      browser: "Google Chrome",
    });
    expect(parsed).toEqual({
      ok: true,
      value: {
        issue: "The examinations form refuses to save a term.",
        affectedPage: "Academics > Examinations",
      },
    });
  });

  it("rejects a description that is too short", () => {
    const parsed = parseSupportReportInput({ ...VALID, issue: "short" });
    expect(parsed.ok).toBe(false);
  });

  it("requires an affected page", () => {
    const parsed = parseSupportReportInput({ ...VALID, affectedPage: "   " });
    expect(parsed.ok).toBe(false);
  });

  it("rejects an over-long page name", () => {
    const parsed = parseSupportReportInput({
      ...VALID,
      affectedPage: "x".repeat(201),
    });
    expect(parsed.ok).toBe(false);
  });

  it("rejects a non-object body", () => {
    expect(parseSupportReportInput(null).ok).toBe(false);
    expect(parseSupportReportInput([]).ok).toBe(false);
  });
});

describe("resolveSupportContact", () => {
  it("has no personal contact defaults baked into the code", () => {
    const contact = resolveSupportContact();
    expect(contact.email).not.toMatch(/@gmail\.com$/);
    expect(contact.phone).not.toBe("+233548501161");
    expect(contact.whatsapp).not.toBe("+233548501161");
  });

  it("uses the configured environment variables", () => {
    process.env.SUPPORT_EMAIL = "support@example.com";
    process.env.SUPPORT_PHONE = "+233200000000";
    process.env.SUPPORT_WHATSAPP = "+233200000001";
    expect(resolveSupportContact()).toEqual({
      email: "support@example.com",
      phone: "+233200000000",
      whatsapp: "+233200000001",
    });
  });
});

describe("sendSupportReportEmail", () => {
  it("reports that delivery is not configured without an API key", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    const result = await sendSupportReportEmail(EMAIL_REPORT);

    expect(result).toEqual({ ok: false, reason: "not_configured" });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("posts the report to Resend and reports success", async () => {
    process.env.RESEND_API_KEY = "test-key";
    process.env.SUPPORT_EMAIL = "support@example.com";
    const fetchMock = vi.fn().mockResolvedValue(new Response("{}", { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);

    const result = await sendSupportReportEmail(EMAIL_REPORT);

    expect(result).toEqual({ ok: true });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("https://api.resend.com/emails");
    expect(init.method).toBe("POST");
    expect((init.headers as Record<string, string>).Authorization).toBe(
      "Bearer test-key",
    );
    const body = JSON.parse(String(init.body)) as {
      to: string[];
      subject: string;
      text: string;
    };
    expect(body.to).toEqual(["support@example.com"]);
    expect(body.subject).toContain("Academics > Examinations");
    expect(body.text).toContain("Alpha Basic School");
    expect(body.text).toContain("admin.alpha@example.com");
  });

  it("honours a recipient override", async () => {
    process.env.RESEND_API_KEY = "test-key";
    process.env.REPORT_EMAIL = "owner@example.com";
    const fetchMock = vi.fn().mockResolvedValue(new Response("{}", { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);

    await sendSupportReportEmail(EMAIL_REPORT);

    const body = JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body)) as {
      to: string[];
    };
    expect(body.to).toEqual(["owner@example.com"]);
  });

  it("reports a provider failure without throwing", async () => {
    process.env.RESEND_API_KEY = "test-key";
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(new Response("denied", { status: 422 })),
    );

    const result = await sendSupportReportEmail(EMAIL_REPORT);

    expect(result).toEqual({ ok: false, reason: "provider_error" });
  });

  it("reports a network failure without throwing", async () => {
    process.env.RESEND_API_KEY = "test-key";
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("offline")));

    const result = await sendSupportReportEmail(EMAIL_REPORT);

    expect(result).toEqual({ ok: false, reason: "provider_error" });
  });
});
