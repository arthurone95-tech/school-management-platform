/**
 * The single source of truth for GES level order.
 *
 * Internal keys keep `jhs1`-`jhs3` for compatibility; people see them as
 * Basic 7-9 (see `gesLevelLabel` in subjects.ts).
 */
export const GES_LEVEL_ORDER = [
  "creche",
  "nursery1",
  "nursery2",
  "kg1",
  "kg2",
  "basic1",
  "basic2",
  "basic3",
  "basic4",
  "basic5",
  "basic6",
  "jhs1",
  "jhs2",
  "jhs3",
] as const;

export type GesLevel = (typeof GES_LEVEL_ORDER)[number];

export function gesLevelIndex(level: string | null | undefined): number {
  if (!level) return -1;
  return GES_LEVEL_ORDER.indexOf(level as GesLevel);
}

/** The next level, or null at Basic 9 (the top). */
export function nextGesLevel(level: string | null | undefined): GesLevel | null {
  const index = gesLevelIndex(level);
  if (index < 0 || index + 1 >= GES_LEVEL_ORDER.length) return null;
  return GES_LEVEL_ORDER[index + 1] ?? null;
}
