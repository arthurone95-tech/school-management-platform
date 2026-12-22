/**
 * Owner-console licence vocabulary.
 *
 * Plan names are commercial metadata, not security rules: the list below is a
 * starting point and can be edited in one place. `planOptionsIncluding` keeps a
 * school's existing value selectable even if it is no longer in the list.
 */

export interface SelectOption {
  readonly value: string;
  readonly label: string;
}

export const OWNER_PLAN_OPTIONS: readonly SelectOption[] = [
  { value: "pilot_free", label: "Pilot (free)" },
  { value: "per_learner_term", label: "Per learner / term" },
  { value: "custom", label: "Custom" },
];

export const SUBSCRIPTION_STATUS_OPTIONS: readonly SelectOption[] = [
  { value: "active", label: "Active" },
  { value: "grace", label: "Grace period" },
  { value: "expired", label: "Expired" },
  { value: "suspended", label: "Suspended" },
  { value: "cancelled", label: "Cancelled" },
];

export function planOptionsIncluding(value: string | null | undefined): SelectOption[] {
  const options = OWNER_PLAN_OPTIONS.map((option) => ({ ...option }));
  if (value && !options.some((option) => option.value === value)) {
    options.push({ value, label: value });
  }
  return options;
}

export function planLabel(value: string | null | undefined): string {
  if (!value) return "No plan";
  return OWNER_PLAN_OPTIONS.find((option) => option.value === value)?.label ?? value;
}

export function subscriptionStatusLabel(value: string | null | undefined): string {
  if (!value) return "Unknown";
  return (
    SUBSCRIPTION_STATUS_OPTIONS.find((option) => option.value === value)?.label ??
    value
  );
}

export type LicenceTone = "ok" | "warning" | "danger";

/** Visual tone for a school's licence badge. */
export function licenceTone(status: string, readOnly: boolean): LicenceTone {
  if (readOnly) return "danger";
  if (status === "grace") return "warning";
  if (status === "active") return "ok";
  return "danger";
}
