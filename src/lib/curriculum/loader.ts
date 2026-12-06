import "server-only";

import kg1Json from "../../../docs/by-class/kg1.json";
import kg2Json from "../../../docs/by-class/kg2.json";
import b1Json from "../../../docs/by-class/b1.json";
import b2Json from "../../../docs/by-class/b2.json";
import b3Json from "../../../docs/by-class/b3.json";
import b4Json from "../../../docs/by-class/b4.json";
import b5Json from "../../../docs/by-class/b5.json";
import b6Json from "../../../docs/by-class/b6.json";
import b7Jhs1Json from "../../../docs/by-class/b7-jhs1.json";
import b8Jhs2Json from "../../../docs/by-class/b8-jhs2.json";
import b9Jhs3Json from "../../../docs/by-class/b9-jhs3.json";

export interface CurriculumSubStrand {
  readonly sub_strand_number: number;
  readonly sub_strand_name: string;
}

export interface CurriculumStrand {
  readonly strand_number: number;
  readonly strand_name: string;
  readonly sub_strands: CurriculumSubStrand[];
}

export interface CurriculumSubject {
  readonly subject: string;
  readonly source_file: string;
  readonly strands: CurriculumStrand[];
}

export interface CurriculumLevel {
  readonly level: string;
  readonly subjects: CurriculumSubject[];
}

interface RawContentStandard {
  readonly code: string;
  readonly description: string;
}

interface RawSubStrand {
  readonly sub_strand_number: number;
  readonly sub_strand_name: string;
  readonly content_standards: RawContentStandard[];
}

interface RawStrand {
  readonly strand_number: number;
  readonly strand_name: string;
  readonly sub_strands: RawSubStrand[];
}

interface RawSubject {
  readonly subject: string;
  readonly source_file: string;
  readonly strands: RawStrand[];
}

interface RawLevel {
  readonly level: string;
  readonly subjects: RawSubject[];
}

function normaliseName(name: string): string {
  return (name ?? "").trim();
}

function normaliseSubStrand(raw: RawSubStrand): CurriculumSubStrand {
  return {
    sub_strand_number: raw.sub_strand_number,
    sub_strand_name: normaliseName(raw.sub_strand_name) || `Sub-strand ${raw.sub_strand_number}`,
  };
}

function normaliseStrand(raw: RawStrand): CurriculumStrand {
  return {
    strand_number: raw.strand_number,
    strand_name: normaliseName(raw.strand_name) || `Strand ${raw.strand_number}`,
    sub_strands: (raw.sub_strands ?? []).map(normaliseSubStrand),
  };
}

function normaliseSubject(raw: RawSubject): CurriculumSubject {
  return {
    subject: normaliseName(raw.subject),
    source_file: raw.source_file,
    strands: (raw.strands ?? []).map(normaliseStrand),
  };
}

function normaliseLevel(raw: RawLevel): CurriculumLevel {
  return {
    level: raw.level,
    subjects: (raw.subjects ?? []).map(normaliseSubject),
  };
}

const CURRICULUM_BY_LEVEL: Record<string, CurriculumLevel> = {
  KG1: normaliseLevel(kg1Json as RawLevel),
  KG2: normaliseLevel(kg2Json as RawLevel),
  B1: normaliseLevel(b1Json as RawLevel),
  B2: normaliseLevel(b2Json as RawLevel),
  B3: normaliseLevel(b3Json as RawLevel),
  B4: normaliseLevel(b4Json as RawLevel),
  B5: normaliseLevel(b5Json as RawLevel),
  B6: normaliseLevel(b6Json as RawLevel),
  "B7/JHS1": normaliseLevel(b7Jhs1Json as RawLevel),
  "B8/JHS2": normaliseLevel(b8Jhs2Json as RawLevel),
  "B9/JHS3": normaliseLevel(b9Jhs3Json as RawLevel),
};

const GES_LEVEL_TO_CURRICULUM_LEVEL: Record<string, string> = {
  creche: "KG1",
  nursery1: "KG1",
  nursery2: "KG1",
  kg1: "KG1",
  kg2: "KG2",
  basic1: "B1",
  basic2: "B2",
  basic3: "B3",
  basic4: "B4",
  basic5: "B5",
  basic6: "B6",
  jhs1: "B7/JHS1",
  jhs2: "B8/JHS2",
  jhs3: "B9/JHS3",
};

/** Map a class `ges_level` to the curriculum level key used in docs/by-class/. */
export function gesLevelToCurriculumLevel(gesLevel: string | null): string | null {
  if (!gesLevel) return null;
  return GES_LEVEL_TO_CURRICULUM_LEVEL[gesLevel.toLowerCase()] ?? null;
}

/** Load the curriculum hierarchy for a level, without content_standards. */
export function getCurriculumLevel(level: string): CurriculumLevel | undefined {
  return CURRICULUM_BY_LEVEL[level];
}

/** All available curriculum levels. */
export function getCurriculumLevels(): string[] {
  return Object.keys(CURRICULUM_BY_LEVEL);
}

/** Find a subject within a level by subject name (case-insensitive). */
export function findSubject(level: string, subjectName: string): CurriculumSubject | undefined {
  const levelData = CURRICULUM_BY_LEVEL[level];
  if (!levelData) return undefined;
  return levelData.subjects.find(
    (s) => s.subject.toLowerCase() === subjectName.toLowerCase(),
  );
}

/** Find a strand within a subject by strand number. */
export function findStrand(
  subject: CurriculumSubject,
  strandNumber: number,
): CurriculumStrand | undefined {
  return subject.strands.find((s) => s.strand_number === strandNumber);
}

/** Find a sub-strand within a strand by sub-strand number. */
export function findSubStrand(
  strand: CurriculumStrand,
  subStrandNumber: number,
): CurriculumSubStrand | undefined {
  return strand.sub_strands.find((s) => s.sub_strand_number === subStrandNumber);
}
