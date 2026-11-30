/**
 * Custom framework calculator (Phase 8).
 *
 * Same shape as the GES calculator: subject totals, grades from bands,
 * competition ranking. The only difference is that a subject total is the sum
 * of component contributions `score / max_score * weight`.
 */

export interface CustomComponent {
  readonly name: string;
  readonly maxScore: number;
  readonly weight: number;
}

export interface CustomBand {
  readonly min: number;
  readonly grade?: string;
  readonly label?: string;
  readonly remark: string;
}

export interface CustomComponentScore {
  readonly componentName: string;
  readonly score: number | null;
}

export function subjectTotal(
  components: readonly CustomComponent[],
  scores: readonly CustomComponentScore[],
): number | null {
  let total = 0;
  let complete = true;
  for (const component of components) {
    const score = scores.find((entry) => entry.componentName === component.name)?.score ?? null;
    if (score === null) {
      complete = false;
      break;
    }
    if (component.maxScore <= 0) return null;
    total += (score / component.maxScore) * component.weight;
  }
  if (!complete) return null;
  return Math.round(total * 10) / 10;
}

export function gradeForBands(
  total: number | null,
  bands: readonly CustomBand[],
): { readonly grade: string; readonly remark: string } | null {
  if (total === null) return null;
  const sorted = [...bands].sort((a, b) => b.min - a.min);
  for (const band of sorted) {
    if (total >= band.min) {
      return { grade: band.grade ?? band.label ?? "", remark: band.remark };
    }
  }
  return null;
}

export function rankScores(
  scores: ReadonlyArray<{ readonly id: string; readonly score: number | null }>,
): Map<string, number> {
  const marked = scores
    .filter(
      (entry): entry is { readonly id: string; readonly score: number } =>
        entry.score !== null && Number.isFinite(entry.score),
    )
    .sort((a, b) => b.score - a.score);

  const ranks = new Map<string, number>();
  let previousScore: number | null = null;
  let position = 0;
  marked.forEach((entry, index) => {
    if (previousScore === null || entry.score !== previousScore) {
      position = index + 1;
      previousScore = entry.score;
    }
    ranks.set(entry.id, position);
  });
  return ranks;
}