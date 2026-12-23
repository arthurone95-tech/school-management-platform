/**
 * Pure stream-aware target selection for end-of-year promotions.
 *
 * Kept out of the server-only module so the rules can be unit tested without a
 * database.
 */

export interface PromotionCandidate {
  readonly id: string;
  readonly name: string;
  readonly stream: string | null;
}

export type PromotionTargetChoice =
  | { readonly kind: "target"; readonly candidate: PromotionCandidate }
  | { readonly kind: "needs_choice" }
  | { readonly kind: "none" };

function normaliseStream(stream: string | null | undefined): string {
  return (stream ?? "").trim().toUpperCase();
}

/**
 * Picks the next class for a promoting learner.
 *
 * Same stream letter first, then the level's main (unstreamed) class. Two or
 * more equally valid classes return "needs_choice" rather than guessing.
 * `chosenId` is the administrator's explicit choice from the preview.
 */
export function choosePromotionTarget(
  sourceStream: string | null,
  candidates: readonly PromotionCandidate[],
  chosenId?: string | null,
): PromotionTargetChoice {
  if (chosenId) {
    const chosen = candidates.find((candidate) => candidate.id === chosenId);
    return chosen ? { kind: "target", candidate: chosen } : { kind: "none" };
  }

  const stream = normaliseStream(sourceStream);
  if (stream) {
    const sameStream = candidates.filter(
      (candidate) => normaliseStream(candidate.stream) === stream,
    );
    if (sameStream.length === 1 && sameStream[0]) {
      return { kind: "target", candidate: sameStream[0] };
    }
    if (sameStream.length > 1) return { kind: "needs_choice" };
  }

  const main = candidates.filter(
    (candidate) => normaliseStream(candidate.stream) === "",
  );
  if (main.length === 1 && main[0]) {
    return { kind: "target", candidate: main[0] };
  }
  if (main.length > 1) return { kind: "needs_choice" };
  if (candidates.length === 1 && candidates[0]) {
    return { kind: "target", candidate: candidates[0] };
  }
  if (candidates.length === 0) return { kind: "none" };
  return { kind: "needs_choice" };
}
