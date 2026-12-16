import "server-only";

/**
 * Platform support contact details (D-048).
 *
 * The values below are the confirmed defaults supplied by the platform owner.
 * They can be overridden with the server-only `SUPPORT_EMAIL` and
 * `SUPPORT_PHONE` variables without a code change, and both are display
 * values, not secrets. They are shown on the Help & Support page and on the
 * Privacy and Terms page so administrators can reach the platform team.
 */
export const DEFAULT_SUPPORT_EMAIL = "arthurtahil64@gmail.com";
export const DEFAULT_SUPPORT_PHONE = "+233548501161";

export interface SupportContact {
  readonly email: string;
  readonly phone: string;
}

export function resolveSupportContact(): SupportContact {
  return {
    email: process.env.SUPPORT_EMAIL?.trim() || DEFAULT_SUPPORT_EMAIL,
    phone: process.env.SUPPORT_PHONE?.trim() || DEFAULT_SUPPORT_PHONE,
  };
}

/** Where a submitted technical report is sent. Defaults to the support email. */
export function resolveReportRecipient(): string {
  return process.env.REPORT_EMAIL?.trim() || resolveSupportContact().email;
}
