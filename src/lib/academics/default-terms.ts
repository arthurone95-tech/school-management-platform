/**
 * Default Term 1 / Term 2 / Term 3 dates for a new academic year.
 *
 * The dates only fill the three terms that are created automatically; the
 * administrator can edit every one of them afterwards. Every date returned is
 * guaranteed to sit inside the academic year it was generated for, which the
 * previous fixed September-to-July dates did not do for a year that started in
 * any other month.
 */
export interface DefaultTerm {
  readonly name: string;
  readonly startsOn: string;
  readonly endsOn: string;
}

const DAY_MS = 86_400_000;

function toDate(iso: string): Date {
  return new Date(`${iso}T00:00:00Z`);
}

function toIso(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function addDays(date: Date, days: number): Date {
  return new Date(date.getTime() + days * DAY_MS);
}

function clamp(value: Date, min: Date, max: Date): Date {
  if (value < min) return min;
  if (value > max) return max;
  return value;
}

/**
 * Returns three non-overlapping terms inside `[startsOn, endsOn]`.
 *
 * A year that opens in late summer and closes in mid-summer (the usual Ghana
 * calendar) gets the standard pattern: September to mid December, January to
 * late March, mid April to late July. Any other year is split into three equal
 * terms separated by two-week breaks.
 */
export function defaultTermsForYear(
  startsOn: string,
  endsOn: string,
): DefaultTerm[] {
  const start = toDate(startsOn);
  const end = toDate(endsOn);
  const totalDays = Math.round((end.getTime() - start.getTime()) / DAY_MS);
  if (!(totalDays > 0)) {
    return [];
  }

  const startMonth = start.getUTCMonth() + 1;
  const endMonth = end.getUTCMonth() + 1;
  const startYear = start.getUTCFullYear();
  const standard =
    (startMonth === 8 || startMonth === 9) &&
    (endMonth === 7 || endMonth === 8) &&
    end.getUTCFullYear() === startYear + 1;

  if (standard) {
    const at = (year: number, month: number, day: number) =>
      clamp(new Date(Date.UTC(year, month - 1, day)), start, end);
    return [
      {
        name: "Term 1",
        startsOn: toIso(start),
        endsOn: toIso(at(startYear, 12, 18)),
      },
      {
        name: "Term 2",
        startsOn: toIso(at(startYear + 1, 1, 5)),
        endsOn: toIso(at(startYear + 1, 3, 27)),
      },
      {
        name: "Term 3",
        startsOn: toIso(at(startYear + 1, 4, 13)),
        endsOn: toIso(end < at(startYear + 1, 7, 24) ? end : at(startYear + 1, 7, 24)),
      },
    ];
  }

  const gap = totalDays >= 90 ? 14 : 0;
  const length = Math.floor((totalDays - 2 * gap) / 3);
  if (length < 1) {
    return [];
  }
  const term1End = addDays(start, length - 1);
  const term2Start = addDays(term1End, gap + 1);
  const term2End = addDays(term2Start, length - 1);
  const term3Start = addDays(term2End, gap + 1);
  return [
    { name: "Term 1", startsOn: toIso(start), endsOn: toIso(term1End) },
    { name: "Term 2", startsOn: toIso(term2Start), endsOn: toIso(term2End) },
    { name: "Term 3", startsOn: toIso(term3Start), endsOn: toIso(end) },
  ];
}
