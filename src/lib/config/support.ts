import "server-only";

const MISSING = "Contact details not set up yet";

function clean(value: string | undefined): string | null {
  const v = value?.trim();
  return v ? v : null;
}

/**
 * Platform support contact details. No personal defaults live in code; real
 * values come from server-only environment variables (see .env.example). These
 * are display values, not secrets.
 */
export function supportEmail(): string {
  const value = clean(process.env.SUPPORT_EMAIL);
  if (value) return value;
  if (process.env.NODE_ENV === "production") {
    console.warn("[support] SUPPORT_EMAIL is not configured.");
    return MISSING;
  }
  return "support@example.invalid";
}

export function supportPhone(): string {
  const value = clean(process.env.SUPPORT_PHONE);
  if (value) return value;
  if (process.env.NODE_ENV === "production") {
    console.warn("[support] SUPPORT_PHONE is not configured.");
    return MISSING;
  }
  return "+233000000000";
}

export function supportWhatsapp(): string {
  const value = clean(process.env.SUPPORT_WHATSAPP);
  if (value) return value;
  if (process.env.NODE_ENV === "production") {
    console.warn("[support] SUPPORT_WHATSAPP is not configured.");
    return MISSING;
  }
  return "+233000000000";
}

export function supportConfigured(): boolean {
  return Boolean(
    clean(process.env.SUPPORT_EMAIL) &&
      (clean(process.env.SUPPORT_PHONE) || clean(process.env.SUPPORT_WHATSAPP)),
  );
}

export interface SupportContact {
  readonly email: string;
  readonly phone: string;
  readonly whatsapp: string;
}

export function resolveSupportContact(): SupportContact {
  return {
    email: supportEmail(),
    phone: supportPhone(),
    whatsapp: supportWhatsapp(),
  };
}

/** Where a submitted technical report is sent. Defaults to the support email. */
export function resolveReportRecipient(): string {
  return clean(process.env.REPORT_EMAIL) ?? supportEmail();
}
