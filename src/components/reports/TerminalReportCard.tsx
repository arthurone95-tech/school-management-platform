"use client";

import type { ReactNode } from "react";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { createPortal } from "react-dom";

import type { SignOffMode } from "@/lib/administration/types";
import { isJuniorHigh, JHS_BANDS, PRIMARY_BANDS } from "@/lib/school/ges-calculator";

import "./report-card.css";

export interface TerminalSubject {
  readonly name: string;
  readonly classScore?: number | null;
  readonly examScore?: number | null;
  readonly totalScore?: number | null;
  readonly position?: number | string | null;
  readonly remarks?: string | null;
  readonly grade?: string | null;
  readonly rubric?: "VG" | "G" | "NH" | "GOLD" | "SILVER" | "BRONZE" | null;
}

export interface TerminalBills {
  readonly schoolFees?: number | null;
  readonly arrears?: number | null;
  readonly nextTermFee?: number | null;
  readonly motivationalFees?: number | null;
  readonly maintenanceFees?: number | null;
  readonly firstAid?: number | null;
  readonly total?: number | null;
}

export interface TerminalReportCardProps {
  readonly schoolName: string;
  readonly studentName: string;
  readonly className: string;
  /** Stored class level, so custom class names still get the right scale. */
  readonly gesLevel?: string | null;
  readonly positionInClass?: number | string | null;
  readonly nextTermBegins?: string | null;
  readonly term?: string | null;
  readonly academicYear?: string | null;
  readonly createdAt?: string | null;
  readonly subjects: ReadonlyArray<TerminalSubject>;
  readonly attendance?: number | null;
  readonly totalDays?: number | null;
  readonly conduct?: string | null;
  readonly attitude?: string | null;
  readonly interest?: string | null;
  readonly teacherRemarks?: string | null;
  readonly headTeacherRemarks?: string | null;
  readonly reportStatus?: "draft" | "confirmed";
  readonly headmasterSignatureUrl?: string | null;
  readonly teacherSignatureUrl?: string | null;
  readonly signOffMode?: SignOffMode | null;
  readonly signatoryName?: string | null;
  readonly signatoryTitle?: string | null;
  readonly confirmedAt?: string | null;
  readonly promotedTo?: string | null;
  readonly bills?: TerminalBills | null;
  readonly earlyYears?: boolean;
  readonly numberOnRoll?: number | null;
  /** Optional override. When omitted the card loads the school's logo itself. */
  readonly logoUrl?: string | null;
}

function ordinalSuffix(n: number): string {
  const num = Math.trunc(n);
  const s = ["th", "st", "nd", "rd"];
  const v = num % 100;
  return `${num}${s[(v - 20) % 10] || s[v] || s[0]}`;
}

function positionLabel(position: number | string | null | undefined): string {
  if (position === null || position === undefined || position === "-") {
    return "-";
  }
  const numeric = typeof position === "number" ? position : Number(position);
  return Number.isFinite(numeric) ? ordinalSuffix(numeric) : String(position);
}

/** Bill cells sit under a GH¢ column, so only the figure is printed. */
function money(value: number | null | undefined): string {
  return typeof value === "number" ? value.toFixed(2) : "";
}

/** Arrears are treated as a positive amount on the report card. */
function moneyAbs(value: number | null | undefined): string {
  return typeof value === "number" ? Math.abs(value).toFixed(2) : "";
}

/** Scores are whole numbers in normal use; drop the trailing ".0" if present. */
function score(value: number | null | undefined): string {
  if (value === null || value === undefined) return "–";
  return String(Math.round(value * 100) / 100);
}

function dateLabel(value: string | null | undefined): string {
  if (!value) return "";
  if (!/^\d{4}-\d{2}-\d{2}/.test(value)) return value;
  return new Date(value).toLocaleDateString("en-GB");
}

function sheetTitle(
  className: string,
  juniorHigh: boolean,
  earlyYears: boolean | undefined,
): string {
  if (earlyYears) return "EARLY YEARS TERMINAL REPORT SHEET";
  if (juniorHigh) {
    return "JUNIOR HIGH SCHOOL TERMINAL REPORT SHEET";
  }
  if (/primary|(basic|b\.?)\s*[1-6]\b/i.test(className)) {
    return "PRIMARY SCHOOL TERMINAL REPORT SHEET";
  }
  return "TERMINAL REPORT SHEET";
}

/* A4 is 210 x 297mm. With 8mm print margins the printable area is 194 x 281mm;
   leave 2mm of slack so browser rounding never clips the outer borders. */
const PX_PER_MM = 96 / 25.4;
const SHEET_WIDTH = 194 * PX_PER_MM;
const SHEET_MAX_HEIGHT = 279 * PX_PER_MM;
const PAGE_WIDTH = 210 * PX_PER_MM;

const MAX_EXTRA_ROW_MM = 3.5;
const MAX_EXTRA_GAP_MM = 2.5;
const MIN_SCALE = 0.35;

interface SheetFit {
  readonly scale: number;
  readonly rowExtraMm: number;
  readonly gapExtraMm: number;
}

function applyFit(sheet: HTMLElement, fit: SheetFit) {
  sheet.style.setProperty("--rc-extra-row", `${fit.rowExtraMm.toFixed(3)}mm`);
  sheet.style.setProperty("--rc-extra-gap", `${fit.gapExtraMm.toFixed(3)}mm`);
  sheet.style.zoom = String(fit.scale);
  sheet.style.width = `${SHEET_WIDTH / fit.scale}px`;
}

function measuredHeight(sheet: HTMLElement, fit: SheetFit): number {
  applyFit(sheet, fit);
  return sheet.getBoundingClientRect().height;
}

/**
 * Fills the single A4 page: first expands row height and spacing evenly when
 * there is room left over, then finds the largest scale that still fits. Every
 * candidate re-measures after its width and spacing change, because changing
 * the width changes text wrapping.
 */
function computeFit(sheet: HTMLElement): SheetFit {
  let fit: SheetFit = { scale: 1, rowExtraMm: 0, gapExtraMm: 0 };
  let height = measuredHeight(sheet, fit);

  if (height < SHEET_MAX_HEIGHT - 1) {
    let lo = 0;
    let hi = 1;
    let best = fit;
    for (let i = 0; i < 9; i += 1) {
      const mid = (lo + hi) / 2;
      const candidate: SheetFit = {
        scale: 1,
        rowExtraMm: mid * MAX_EXTRA_ROW_MM,
        gapExtraMm: mid * MAX_EXTRA_GAP_MM,
      };
      if (measuredHeight(sheet, candidate) <= SHEET_MAX_HEIGHT) {
        best = candidate;
        lo = mid;
      } else {
        hi = mid;
      }
    }
    fit = best;
    height = measuredHeight(sheet, fit);
  }

  if (height > SHEET_MAX_HEIGHT) {
    let lo = MIN_SCALE;
    let hi = fit.scale;
    let best: SheetFit = { ...fit, scale: lo };
    for (let i = 0; i < 12; i += 1) {
      const mid = (lo + hi) / 2;
      const candidate: SheetFit = { ...fit, scale: mid };
      if (measuredHeight(sheet, candidate) <= SHEET_MAX_HEIGHT) {
        best = candidate;
        lo = mid;
      } else {
        hi = mid;
      }
    }
    fit = best;
  }

  applyFit(sheet, fit);
  return fit;
}

const noopSubscribe = () => () => {};

function Field({
  label,
  value,
  grow = 1,
}: {
  readonly label: string;
  readonly value?: ReactNode;
  readonly grow?: number;
}) {
  return (
    <div className="rc-field" style={{ flexGrow: grow }}>
      <span className="rc-field__label">{label}:</span>
      <span className="rc-field__value">{value}</span>
    </div>
  );
}

function Logo({ url }: { readonly url: string | null }) {
  return (
    <div className="rc-logo">
      {url ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={url} alt="School logo" />
      ) : null}
    </div>
  );
}

export function TerminalReportCard(props: TerminalReportCardProps) {
  const {
    schoolName,
    studentName,
    className,
    positionInClass,
    nextTermBegins,
    term,
    academicYear,
    createdAt,
    subjects,
    attendance,
    totalDays,
    conduct,
    attitude,
    interest,
    teacherRemarks,
    headTeacherRemarks,
    reportStatus,
    headmasterSignatureUrl,
    teacherSignatureUrl,
    signOffMode,
    signatoryName,
    signatoryTitle,
    confirmedAt,
    promotedTo,
    bills,
    earlyYears,
    numberOnRoll,
  } = props;

  const juniorHigh = isJuniorHigh(props.gesLevel, className);
  const nurseryOrKg =
    props.gesLevel === "nursery1" ||
    props.gesLevel === "nursery2" ||
    props.gesLevel === "kg1" ||
    props.gesLevel === "kg2" ||
    /(?:nursery\s*[12]|kindergarten\s*[12]|\bkg\s*[12])\b/i.test(className);
  const kindergarten =
    props.gesLevel === "kg1" ||
    props.gesLevel === "kg2" ||
    /(?:kindergarten\s*[12]|\bkg\s*[12])\b/i.test(className);
  const creche =
    props.gesLevel === "creche" || /cr[eè]che/i.test(className);
  const [fetchedLogo, setFetchedLogo] = useState<string | null>(null);
  const logoUrl = props.logoUrl ?? fetchedLogo;
  const frameRef = useRef<HTMLDivElement>(null);
  const pageRef = useRef<HTMLDivElement>(null);
  const screenRef = useRef<HTMLDivElement>(null);
  const printRef = useRef<HTMLDivElement>(null);
  const mounted = useSyncExternalStore(noopSubscribe, () => true, () => false);

  useEffect(() => {
    if (props.logoUrl) return;
    let cancelled = false;
    void (async () => {
      try {
        const response = await fetch("/api/school-logo");
        const body = (await response.json().catch(() => ({}))) as {
          logoUrl?: string | null;
        };
        if (!cancelled && response.ok) setFetchedLogo(body.logoUrl ?? null);
      } catch {
        // The report card is still valid without a logo.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [props.logoUrl]);

  // Measure the print-width copy and apply the same result to screen and print.
  const fitSheets = useCallback(() => {
    if (!printRef.current) return;
    const fit = computeFit(printRef.current);
    if (screenRef.current) applyFit(screenRef.current, fit);
  }, []);

  useLayoutEffect(() => {
    fitSheets();
    const onRefit = () => fitSheets();
    window.addEventListener("resize", onRefit);
    window.addEventListener("beforeprint", onRefit);
    const printMedia = window.matchMedia("print");
    printMedia.addEventListener("change", onRefit);
    return () => {
      window.removeEventListener("resize", onRefit);
      window.removeEventListener("beforeprint", onRefit);
      printMedia.removeEventListener("change", onRefit);
    };
  });

  // Narrow screens see the whole page scaled down, with the same layout.
  useLayoutEffect(() => {
    const frame = frameRef.current;
    const page = pageRef.current;
    if (!frame || !page) return;
    const resize = () => {
      page.style.zoom = String(Math.min(1, frame.clientWidth / PAGE_WIDTH));
    };
    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(frame);
    return () => observer.disconnect();
  }, []);

  const numericSubjects = subjects.filter(
    (s) => s.classScore !== undefined || s.examScore !== undefined,
  );
  const hasNumeric = numericSubjects.length > 0;

  let totalClass = 0;
  let totalExam = 0;
  let totalOverall = 0;
  let markedSubjects = 0;
  const subjectRows: ReactNode[] = [];

  if (hasNumeric) {
    for (const subject of numericSubjects) {
      const cs = subject.classScore ?? null;
      const es = subject.examScore ?? null;
      const ts =
        subject.totalScore ??
        (cs !== null && es !== null ? cs + es : null);
      if (cs !== null) {
        totalClass += cs;
      }
      if (es !== null) {
        totalExam += es;
      }
      if (ts !== null) {
        totalOverall += ts;
        markedSubjects += 1;
      }
      subjectRows.push(
        <tr key={subject.name}>
          <td>{subject.name}</td>
          <td>{score(cs)}</td>
          <td>{score(es)}</td>
          <td>{score(ts)}</td>
          <td>{positionLabel(subject.position)}</td>
          <td>{subject.remarks ?? "-"}</td>
        </tr>,
      );
    }
  } else {
    for (const subject of subjects) {
      subjectRows.push(
        <tr key={subject.name}>
          <td>{subject.name}</td>
          <td>{subject.grade ?? "-"}</td>
          <td>-</td>
          <td>-</td>
          <td>-</td>
          <td>{subject.remarks ?? "-"}</td>
        </tr>,
      );
    }
  }

  const posNum =
    typeof positionInClass === "number" ? positionInClass : Number(positionInClass);
  const posDisplay =
    positionInClass !== undefined && positionInClass !== null && positionInClass !== "-" && !Number.isNaN(posNum)
      ? ordinalSuffix(posNum)
      : "";

  const createdAtDisplay = dateLabel(createdAt);
  const confirmedAtDisplay = dateLabel(confirmedAt) || createdAtDisplay;

  const billValues = [
    bills?.schoolFees,
    bills?.arrears,
    bills?.nextTermFee,
    bills?.motivationalFees,
    bills?.maintenanceFees,
    bills?.firstAid,
  ];
  const hasAnyBill = billValues.some((value) => typeof value === "number");
  // Arrears are added as a positive amount (never subtracted) on the report card.
  const billTotal = hasAnyBill
    ? billValues.reduce<number>((sum, value, index) => {
        if (typeof value !== "number") return sum;
        const amount = index === 1 ? Math.abs(value) : value;
        return sum + amount;
      }, 0)
    : typeof bills?.total === "number"
      ? bills.total
      : null;

  const confirmed = reportStatus === "confirmed";

  const sheet = (
    <>
      <header className="rc-header">
        <Logo url={logoUrl} />
        <div className="rc-header__text">
          <h2 className="rc-school">{schoolName}</h2>
          <p className="rc-title">{sheetTitle(className, juniorHigh, earlyYears)}</p>
        </div>
        <Logo url={logoUrl} />
      </header>

      <div className="rc-row">
        <Field label="NAME" value={studentName.toUpperCase()} grow={4} />
        <Field label="TERM" value={term} />
      </div>
      <div className="rc-row">
        <Field label="YEAR" value={academicYear} />
        <Field label="NO. ON ROLL" value={numberOnRoll} />
        <Field label="DATE" value={createdAtDisplay} />
      </div>
      <div className="rc-row">
        <Field label="CLASS" value={className} />
        <Field label="POSITION IN CLASS" value={posDisplay} grow={2} />
      </div>
      <div className="rc-row">
        <Field label="NEXT TERM BEGINS" value={dateLabel(nextTermBegins)} />
      </div>

      {subjects.length === 0 ? (
        <p className="rc-empty">No subject data available.</p>
      ) : earlyYears ? (
        <table className="rc-table rc-subjects rc-subjects--early">
          <thead>
            <tr>
              <th>SUBJECTS</th>
              {kindergarten ? (
                <>
                  <th>GOLD<br />(G)</th>
                  <th>SILVER<br />(S)</th>
                  <th>BRONZE<br />(B)</th>
                </>
              ) : (
                <>
                  <th>VG</th>
                  <th>G</th>
                  <th>NH</th>
                </>
              )}
              <th>REMARKS</th>
            </tr>
          </thead>
          <tbody>
            {subjects.map((subject) => {
              const rating = subject.rubric ?? subject.grade;
              const isGold = rating === "GOLD" || rating === "VG";
              const isSilver = rating === "SILVER" || rating === "G";
              const isBronze = rating === "BRONZE" || rating === "NH";
              return (
                <tr key={subject.name}>
                  <td>{subject.name}</td>
                  <td>{(kindergarten ? isGold : rating === "VG") ? "✓" : ""}</td>
                  <td>{(kindergarten ? isSilver : rating === "G") ? "✓" : ""}</td>
                  <td>{(kindergarten ? isBronze : rating === "NH") ? "✓" : ""}</td>
                  <td>{subject.remarks ?? "-"}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      ) : (
        <table className="rc-table rc-subjects">
          <thead>
            <tr>
              <th>SUBJECTS</th>
              <th>CLASS<br />SCORE<br />50%</th>
              <th>EXAMS<br />SCORE<br />50%</th>
              <th>TOTAL<br />SCORE<br />100%</th>
              <th>POSITION</th>
              <th>REMARKS</th>
            </tr>
          </thead>
          <tbody>
            {subjectRows}
            {hasNumeric ? (
              <tr className="rc-total">
                <td>TOTAL</td>
                <td>{markedSubjects > 0 ? score(totalClass) : "–"}</td>
                <td>{markedSubjects > 0 ? score(totalExam) : "–"}</td>
                <td>{markedSubjects > 0 ? score(totalOverall) : "–"}</td>
                <td />
                <td />
              </tr>
            ) : null}
          </tbody>
        </table>
      )}

      <div className="rc-row">
        <Field label="ATTENDANCE" value={attendance} />
        <Field label="OUT OF A TOTAL OF" value={totalDays} />
        <Field label="PROMOTED TO" value={promotedTo} />
      </div>
      <div className="rc-row"><Field label="CONDUCT" value={conduct} /></div>
      <div className="rc-row"><Field label="ATTITUDE" value={attitude} /></div>
      <div className="rc-row"><Field label="INTEREST" value={interest} /></div>
      <div className="rc-row"><Field label="CLASS TEACHER’S REMARKS" value={teacherRemarks} /></div>
      <div className="rc-row"><Field label="HEAD TEACHER’S REMARKS" value={headTeacherRemarks} /></div>

      <p className="rc-signatures-title">SIGNATURES</p>
      <div className="rc-row rc-signatures">
        <Field
          label="CLASS TEACHER"
          value={
            teacherSignatureUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img className="rc-signature" src={teacherSignatureUrl} alt="Class teacher signature" />
            ) : null
          }
        />
        <Field
          label="HEADMASTER"
          value={
            !confirmed ? null : signOffMode === "stamp" ? (
              <span className="rc-stamp">
                {signatoryName ?? "Headmaster"}, {signatoryTitle ?? "Headmaster"} · {confirmedAtDisplay}
              </span>
            ) : headmasterSignatureUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img className="rc-signature rc-signature--head" src={headmasterSignatureUrl} alt="Headmaster signature" />
            ) : null
          }
        />
      </div>

      <div className="rc-boxes">
        <table
          className={
            "rc-table rc-key " +
            (earlyYears ? "rc-key--early" : "rc-key--basic") +
            (kindergarten ? " rc-key--kg" : "")
          }
        >
          <colgroup>
            <col className="rc-key-col-level" />
            <col className="rc-key-col-detail" />
          </colgroup>
          <thead>
            <tr>
              <th colSpan={2}>LEVEL OF PROFICIENCY SCALE</th>
            </tr>
            <tr>
              <th>PROFICIENCY</th>
              <th>{earlyYears ? "DESCRIPTOR" : "SCORE"}</th>
            </tr>
          </thead>
          <tbody>
            {earlyYears ? (
              kindergarten ? (
                <>
                  <tr>
                    <td className="rc-key-level">Gold</td>
                    <td className="rc-key-detail">
                      Demonstrates excellent mastery and flexible application of knowledge, skills, attitudes and values.
                    </td>
                  </tr>
                  <tr>
                    <td className="rc-key-level">Silver</td>
                    <td className="rc-key-detail">
                      Demonstrates adequate mastery and independent application of fundamental knowledge, skills, attitudes and values.
                    </td>
                  </tr>
                  <tr>
                    <td className="rc-key-level">Bronze</td>
                    <td className="rc-key-detail">
                      Demonstrates developing proficiency in knowledge, skills, attitudes and values, requiring some or continuous guidance to apply learning independently.
                    </td>
                  </tr>
                </>
              ) : (
                <>
                  <tr>
                    <td className="rc-key-level">VG</td>
                    <td className="rc-key-detail">Very Good</td>
                  </tr>
                  <tr>
                    <td className="rc-key-level">G</td>
                    <td className="rc-key-detail">Good</td>
                  </tr>
                  <tr>
                    <td className="rc-key-level">NH</td>
                    <td className="rc-key-detail">Needs Help</td>
                  </tr>
                </>
              )
            ) : (
              (juniorHigh ? JHS_BANDS : PRIMARY_BANDS).map((band, index) => (
                <tr key={band.code}>
                  <td className="rc-key-level">
                    {`${index + 1}: ${band.descriptor} (${band.code})`}
                  </td>
                  <td className="rc-key-detail">{band.range}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>

        <table className="rc-table rc-bills">
          <thead>
            <tr><th colSpan={2}>BILLS</th></tr>
            <tr><th>ITEM</th><th>GH¢</th></tr>
          </thead>
          <tbody>
            <tr><td>School Fees</td><td>{money(bills?.schoolFees)}</td></tr>
            <tr><td>Arrears</td><td>{moneyAbs(bills?.arrears)}</td></tr>
            <tr><td>Next Term Fees</td><td>{money(bills?.nextTermFee)}</td></tr>
            <tr><td>Motivational Fees</td><td>{money(bills?.motivationalFees)}</td></tr>
            <tr><td>Maintenance Fees</td><td>{money(bills?.maintenanceFees)}</td></tr>
            <tr><td>First Aid</td><td>{money(bills?.firstAid)}</td></tr>
            <tr className="rc-total"><td>TOTAL</td><td>{money(billTotal)}</td></tr>
          </tbody>
        </table>
      </div>
    </>
  );

  return (
    <div className="terminal-report-card" ref={frameRef}>
      <div className="rc-page" ref={pageRef}>
        <div
          className={
            "rc-sheet" +
            (creche ? " rc-sheet--creche" : "") +
            (nurseryOrKg ? " rc-sheet--nursery-kg" : "")
          }
          ref={screenRef}
        >
          {sheet}
        </div>
      </div>
      {mounted
        ? createPortal(
            <div className="rc-print-root" aria-hidden="true">
              <style>{"@page { size: A4 portrait; margin: 8mm; }"}</style>
              <div
                className={
                  "rc-sheet rc-sheet--print" +
                  (creche ? " rc-sheet--creche" : "") +
                  (nurseryOrKg ? " rc-sheet--nursery-kg" : "")
                }
                ref={printRef}
              >
                {sheet}
              </div>
            </div>,
            document.body,
          )
        : null}
    </div>
  );
}
