"use client";

import { useEffect, useState } from "react";

import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { SelectField, TextField } from "@/components/ui/form";
import { Modal } from "@/components/ui/modal";
import type { PromotionPreview } from "@/lib/server/promotions";

const NETWORK_MESSAGE =
  "We could not reach the server. Check your connection and try again.";

interface ApplyResult {
  readonly promoted: number;
  readonly repeated: number;
  readonly graduated: number;
  readonly failed: number;
}

/**
 * Preview-then-confirm dialog for end-of-year promotions.
 *
 * The server recomputes the plan when applying, so the table is guidance and
 * the typed confirmation is the real gate. Nothing moves until PROMOTE is
 * typed and the button is pressed.
 */
export function PromotionPreviewModal({
  open,
  termId,
  onClose,
  onApplied,
}: {
  readonly open: boolean;
  readonly termId: string;
  readonly onClose: () => void;
  readonly onApplied: () => void;
}) {
  const [preview, setPreview] = useState<PromotionPreview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [choices, setChoices] = useState<Record<string, string>>({});
  const [confirm, setConfirm] = useState("");
  const [applying, setApplying] = useState(false);
  const [result, setResult] = useState<ApplyResult | null>(null);

  const choicesKey = JSON.stringify(choices);

  useEffect(() => {
    if (!open || !termId) return;
    let cancelled = false;
    const parsedChoices = JSON.parse(choicesKey) as Record<string, string>;
    void (async () => {
      try {
        const response = await fetch("/api/staff/promotions/apply", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            termId,
            mode: "preview",
            choices: parsedChoices,
          }),
        });
        const data = (await response.json().catch(() => ({}))) as {
          ok?: boolean;
          error?: string;
          preview?: PromotionPreview;
        };
        if (cancelled) return;
        if (!response.ok || data.ok !== true || !data.preview) {
          setError(data.error ?? "The promotion preview could not be loaded.");
          return;
        }
        setPreview(data.preview);
        setError(null);
      } catch {
        if (!cancelled) setError(NETWORK_MESSAGE);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [open, termId, choicesKey]);

  async function apply() {
    setApplying(true);
    setError(null);
    setResult(null);
    try {
      const response = await fetch("/api/staff/promotions/apply", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ termId, mode: "apply", choices, confirm }),
      });
      const data = (await response.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
        result?: ApplyResult;
      };
      if (!response.ok || data.ok !== true || !data.result) {
        setError(data.error ?? "The promotions could not be applied.");
        return;
      }
      setResult(data.result);
      onApplied();
    } catch {
      setError(NETWORK_MESSAGE);
    } finally {
      setApplying(false);
    }
  }

  const unresolvedChoice = (preview?.choiceOptions ?? []).some(
    (option) => !choices[option.sourceClassId],
  );
  const hasActionable =
    (preview?.totals.promote ?? 0) +
      (preview?.totals.repeat ?? 0) +
      (preview?.totals.graduate ?? 0) >
    0;

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Apply promotions"
      description="Preview first. Nothing changes until you type PROMOTE and confirm."
      size="lg"
      footer={
        <div className="cluster cluster--end">
          <Button type="button" variant="ghost" size="sm" onClick={onClose}>
            Cancel
          </Button>
          <Button
            type="button"
            size="sm"
            loading={applying}
            disabled={
              !preview?.isLastTerm ||
              !hasActionable ||
              unresolvedChoice ||
              confirm !== "PROMOTE"
            }
            onClick={() => void apply()}
          >
            Apply promotions
          </Button>
        </div>
      }
    >
      {error ? <Alert variant="error">{error}</Alert> : null}
      {result ? (
        <Alert variant="success">
          Promoted {result.promoted}, repeated {result.repeated}, graduated{" "}
          {result.graduated}
          {result.failed > 0 ? `, ${result.failed} failed` : ""}. Promoted
          learners were moved to their new classes.
        </Alert>
      ) : null}
      {!preview && !error ? (
        <p className="muted" role="status">
          Building the preview…
        </p>
      ) : null}

      {preview ? (
        <div className="stack stack--sm">
          {!preview.isLastTerm ? (
            <Alert variant="warning">
              {preview.termName} is not the last term of its academic year.
              Promotions can only be applied in the last term.
            </Alert>
          ) : null}

          <p className="muted" style={{ margin: 0 }}>
            {preview.termName} · {preview.totals.promote} to promote ·{" "}
            {preview.totals.repeat} to repeat · {preview.totals.graduate} to
            graduate · {preview.totals.needsChoice} needing a choice ·{" "}
            {preview.totals.skipped} skipped · {preview.totals.alreadyApplied}{" "}
            already applied
          </p>

          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Source class</th>
                  <th>Promote</th>
                  <th>Repeat</th>
                  <th>Graduate</th>
                  <th>Needs choice</th>
                  <th>Skipped</th>
                </tr>
              </thead>
              <tbody>
                {preview.groups.map((group) => (
                  <tr key={group.sourceClassId}>
                    <td>{group.sourceClassName}</td>
                    <td>
                      {group.promote}
                      {group.targets.length > 0 ? (
                        <span className="muted">
                          {" "}
                          →{" "}
                          {group.targets
                            .map((target) => `${target.targetClassName} (${target.count})`)
                            .join(", ")}
                        </span>
                      ) : null}
                    </td>
                    <td>{group.repeat}</td>
                    <td>{group.graduate}</td>
                    <td>{group.needsChoice}</td>
                    <td>{group.skipped}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {preview.choiceOptions.length > 0 ? (
            <div className="stack stack--sm">
              <p className="field__label" style={{ margin: 0 }}>
                Choose a target class where it is ambiguous
              </p>
              {preview.choiceOptions.map((option) => (
                <SelectField
                  key={option.sourceClassId}
                  label={option.sourceClassName}
                  value={choices[option.sourceClassId] ?? ""}
                  onChange={(event) =>
                    setChoices((current) => ({
                      ...current,
                      [option.sourceClassId]: event.target.value,
                    }))
                  }
                  options={[
                    { value: "", label: "Choose a class" },
                    ...option.options,
                  ]}
                />
              ))}
            </div>
          ) : null}

          {preview.rows.some((row) => row.reason) ? (
            <details className="framework-ref">
              <summary className="framework-ref__summary">
                <span>Rows that will be skipped</span>
                <span className="framework-ref__hint">View</span>
              </summary>
              <ul className="policy__list">
                {preview.rows
                  .filter((row) => row.reason)
                  .map((row) => (
                    <li key={row.reportCardId}>
                      {row.learnerName} ({row.sourceClassName}): {row.reason}
                    </li>
                  ))}
              </ul>
            </details>
          ) : null}

          <TextField
            label="Type PROMOTE to confirm"
            value={confirm}
            onChange={(event) => setConfirm(event.target.value)}
            placeholder="PROMOTE"
            hint="This is required even after previewing."
          />
        </div>
      ) : null}
    </Modal>
  );
}
