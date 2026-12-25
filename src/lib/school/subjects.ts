/**
 * GES / NaCCA subject mappings per class.
 *
 * These lists mirror the established school framework: Crèche developmental
 * rubrics, Nursery and Kindergarten learning areas, Basic 1–6 and JHS 1–3.
 * `getSubjectsForClass` is the single source of truth used by the GES preset,
 * the assessment reference viewer and the terminal report card.
 */

export interface SubjectEntry {
  readonly name: string;
  readonly isHeading?: boolean;
}

const CRECHE_HEADINGS = new Set<string>([
  "PRACTICAL",
  "HEALTH",
  "EMOTION AND SOCIAL DEVELOPMENT",
  "COGNITIVE AND LANGUAGE DEVELOPMENT",
  "MUSIC, ART AND CREATIVITY",
  "ENVIRONMENTAL STUDIES (ORAL)",
]);

/** Crèche is assessed with developmental rubrics, not numeric scores. */
const CRECHE: readonly string[] = [
  "PRACTICAL",
  "Fine Motor Skills",
  "Care of Others",
  "Care of Environment",
  "Grace Courtesy and Component",
  "HEALTH",
  "Wears Clean Clothes",
  "Good Control of Bladder",
  "Attends Toilet at Acceptable Places and Times",
  "Eats Tidily and Independently",
  "Washes and Cleans Hands",
  "EMOTION AND SOCIAL DEVELOPMENT",
  "Remains Cheerful",
  "Mixes With Others and Show Co-Operation",
  "Shows Confidence During Different Situations",
  "Shows Aggression",
  "Takes Responsibility and Indicates Self-Discipline",
  "COGNITIVE AND LANGUAGE DEVELOPMENT",
  "Concentration-Follows Activity to Conclusion",
  "Can Recite Rhymes and Recall Stories",
  "Tell Name, Sex, Age and Common Objects",
  "Solves Simple Puzzles",
  "Can compare Lengths and Heights",
  "Can Identify and Pair Objects That Are The Same",
  "Scribbles and Write the Numerals from .............To ............",
  "Scribble / Write Letters of The Alphabets",
  "Describe Pictures",
  "Can Count from ...........To.....",
  "Sorts and Group Objects According to Colour, Size, Texture, Shapes, Kinds, Etc.",
  "MUSIC, ART AND CREATIVITY",
  "Enjoys Music, Dancing Dramatization, Modeling and Moulding",
  "Can Draw Man With Three Parts and Enjoys Colouring",
  "ENVIRONMENTAL STUDIES (ORAL)",
  "Can Mention Sources of Water",
  "Can Mention Uses of Water",
  "Can Mention Items Used for Keeping the Environment Clean",
  "Can Identify Parts of The Body",
  "Can State Some Functions of The Parts of The Body",
];

const NURSERY: readonly string[] = [
  "Language Arts",
  "Numeracy",
  "Creative Arts",
  "Physical Development",
  "Environmental Studies",
  "Social Skills",
  "Music & Movement",
];

const KG_1: readonly string[] = [
  "English Language",
  "Mathematics",
  "Science",
  "Creative Arts",
  "Our World Our People",
  "Physical Education",
  "Ghanaian Language",
];

const KG_2: readonly string[] = [
  ...KG_1,
  "Religious & Moral Education",
];

const BASIC: readonly string[] = [
  "ENGLISH LANGUAGE",
  "MATHEMATICS",
  "UCMAS",
  "INTEGRATED SCIENCE",
  "OUR WORLD OUR PEOPLE",
  "HISTORY",
  "CREATIVE ARTS",
  "RELIGIOUS & MORAL EDU.",
  "COMPUTING",
  "GHANAIAN LANGUAGE",
  "FRENCH",
  "PHYSICAL EDUCATION (P.E)",
];

const JHS: readonly string[] = [
  "ENGLISH LANGUAGE",
  "MATHEMATICS",
  "UCMAS",
  "INTEGRATED SCIENCE",
  "CAREER TECHNOLOGY",
  "SOCIAL STUDIES",
  "CREATIVE ARTS",
  "RELIGIOUS & MORAL EDU.",
  "COMPUTING",
  "GHANAIAN LANGUAGE",
  "FRENCH",
  "PHYSICAL EDUCATION (P.E)",
];

/** True when the entry is a category heading rather than an assessable item. */
export function isHeading(entry: SubjectEntry | string): boolean {
  const name = typeof entry === "string" ? entry : entry.name;
  return CRECHE_HEADINGS.has(name);
}

function normalise(className: string): string {
  return className
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
}

function toEntries(subjects: readonly string[]): SubjectEntry[] {
  return subjects.map((name) => ({ name, isHeading: CRECHE_HEADINGS.has(name) }));
}

/**
 * True for Crèche, Nursery and Kindergarten classes. Those levels use
 * developmental rubrics rather than the Basic/JHS 50 + 50 numeric model.
 */
export function isEarlyYearsClass(className: string): boolean {
  const key = normalise(className);
  return (
    key.includes("creche") ||
    key.includes("nursery") ||
    key.startsWith("kg") ||
    key.includes("kindergarten")
  );
}

/** The assessable (non-heading) subject names for a class. */
export function getAssessableSubjectsForClass(className: string): string[] {
  return getSubjectsForClass(className)
    .filter((entry) => !isHeading(entry))
    .map((entry) => entry.name);
}

export function getAssessableSubjectsForLevel(level: string): string[] {
  return getSubjectsForLevel(level)
    .filter((entry) => !isHeading(entry))
    .map((entry) => entry.name);
}

export function isEarlyYearsLevel(level: string): boolean {
  return (
    level === "creche" ||
    level.startsWith("nursery") ||
    level.startsWith("kg")
  );
}

/** Nursery 1-2 and KG 1-2 only (Creche excluded). */
export function isNurseryOrKgLevel(level: string): boolean {
  return level.startsWith("nursery") || level.startsWith("kg");
}

export function isKindergartenLevel(level: string): boolean {
  return level.startsWith("kg");
}

export function isNurseryOrKgClass(className: string): boolean {
  const key = normalise(className);
  return key.includes("nursery") || key.startsWith("kg") || key.includes("kindergarten");
}

export function isKindergartenClass(className: string): boolean {
  const key = normalise(className);
  return key.startsWith("kg") || key.includes("kindergarten");
}

/** Next class on promotion (Creche -> Nursery 1 ... Basic 8 -> Basic 9).
 *  Basic 9 has no next class and returns its own name. */
export function nextClassName(className: string): string {
  const key = className.trim().toLowerCase().replace(/\s+/g, " ");
  const map: Record<string, string> = {
    creche: "Nursery 1",
    "crèche": "Nursery 1",
    "nursery 1": "Nursery 2",
    "nursery 2": "Kindergarten 1",
    "kindergarten 1": "Kindergarten 2",
    "kg 1": "Kindergarten 2",
    "kg1": "Kindergarten 2",
    "kindergarten 2": "Basic 1",
    "kg 2": "Basic 1",
    "kg2": "Basic 1",
    "basic 1": "Basic 2",
    "basic 2": "Basic 3",
    "basic 3": "Basic 4",
    "basic 4": "Basic 5",
    "basic 5": "Basic 6",
    "basic 6": "Basic 7",
    "basic 7": "Basic 8",
    "basic 8": "Basic 9",
  };
  return map[key] ?? className;
}

/** Human labels for the stored GES level keys. JHS keys stay for compatibility. */
export const GES_LEVEL_LABELS: Readonly<Record<string, string>> = {
  creche: "Creche",
  nursery1: "Nursery 1",
  nursery2: "Nursery 2",
  kg1: "Kindergarten 1",
  kg2: "Kindergarten 2",
  basic1: "Basic 1",
  basic2: "Basic 2",
  basic3: "Basic 3",
  basic4: "Basic 4",
  basic5: "Basic 5",
  basic6: "Basic 6",
  jhs1: "Basic 7",
  jhs2: "Basic 8",
  jhs3: "Basic 9",
};

export function gesLevelLabel(level: string | null | undefined): string | null {
  if (!level) return null;
  return GES_LEVEL_LABELS[level] ?? level;
}

/**
 * Class name for display: a custom name keeps its level visible, e.g.
 * "Diamond · Basic 4". A standard name is shown once.
 */
export function classDisplayName(
  name: string,
  level: string | null | undefined,
): string {
  const label = gesLevelLabel(level);
  if (!label) return name;
  if (name.trim().toLowerCase() === label.toLowerCase()) return name;
  return `${name} · ${label}`;
}

/** Levels that may be copied into a parallel stream class. */
export function isStreamCopyLevel(level: string | null | undefined): boolean {
  if (!level) return false;
  return /^(basic[1-6]|jhs[1-3])$/.test(level);
}

export interface ClassIdentity {
  readonly gesLevel?: string | null;
  readonly name: string;
}

/** Level first, class name only as a fallback. */
export function resolveSubjectsForClass(identity: ClassIdentity): SubjectEntry[] {
  return identity.gesLevel
    ? getSubjectsForLevel(identity.gesLevel)
    : getSubjectsForClass(identity.name);
}

export function resolveAssessableSubjects(identity: ClassIdentity): string[] {
  return resolveSubjectsForClass(identity)
    .filter((entry) => !isHeading(entry))
    .map((entry) => entry.name);
}

export function resolveIsEarlyYears(identity: ClassIdentity): boolean {
  return identity.gesLevel
    ? isEarlyYearsLevel(identity.gesLevel)
    : isEarlyYearsClass(identity.name);
}

/**
 * Returns the standard GES subjects for a class level key (Phase 1a).
 * Used when `classes.ges_level` is set; falls back to name matching otherwise.
 */
export function getSubjectsForLevel(level: string): SubjectEntry[] {
  switch (level) {
    case "creche":
      return toEntries(CRECHE);
    case "nursery1":
    case "nursery2":
      return toEntries(NURSERY);
    case "kg1":
      return toEntries(KG_1);
    case "kg2":
      return toEntries(KG_2);
    case "basic1":
    case "basic2":
    case "basic3":
      return toEntries(BASIC);
    case "basic4":
    case "basic5":
    case "basic6":
      return toEntries(BASIC);
    case "jhs1":
    case "jhs2":
    case "jhs3":
      return toEntries(JHS);
    default:
      return toEntries(BASIC);
  }
}

/**
 * Returns the standard subjects for a class name. Accepts display names
 * ("Basic 4", "JHS 2", "Crèche") and stored keys ("basic4", "jhs2", "creche").
 */
export function getSubjectsForClass(className: string): SubjectEntry[] {
  const key = normalise(className);

  if (key.includes("creche")) return toEntries(CRECHE);
  if (key.includes("nursery")) return toEntries(NURSERY);
  if (key.startsWith("kg2") || key.includes("kindergarten2")) {
    return toEntries(KG_2);
  }
  if (key.startsWith("kg1") || key.includes("kindergarten1")) {
    return toEntries(KG_1);
  }
  // Basic 7-9 keep their jhs level keys; a name-only fallback must still use
  // the Basic 7-9 subject list rather than the lower-primary one.
  if (/basic[789]/.test(key) || key.includes("jhs") || key.includes("juniorhigh")) {
    return toEntries(JHS);
  }
  if (key.includes("basic")) return toEntries(BASIC);
  // KG 2 before KG 1, because "kg" alone should not match the wrong level.
  if (key.includes("kg")) return toEntries(KG_1);
  return toEntries(BASIC);
}
