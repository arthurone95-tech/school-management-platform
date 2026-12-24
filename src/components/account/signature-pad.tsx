"use client";

import { useEffect, useRef, useState } from "react";

import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";

const NETWORK_MESSAGE =
  "We could not reach the server. Check your connection and try again.";
const CANVAS_WIDTH = 480;
const CANVAS_HEIGHT = 160;

/**
 * The teacher's report card signature.
 *
 * Uses a plain canvas (same approach as the headmaster sign-off pad, no new
 * dependency). The signature is drawn in black on a white signing area and
 * saved as PNG. Once a signature is saved the large signing area is collapsed:
 * only a small preview and an Edit button are shown, and Edit re-opens the pad.
 */
export function SignaturePad() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const drawingRef = useRef(false);
  const [savedUrl, setSavedUrl] = useState<string | null>(null);
  const [showPad, setShowPad] = useState(false);
  const [hasDrawn, setHasDrawn] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const response = await fetch("/api/staff/account/signature", {
          headers: { Accept: "application/json" },
        });
        const body = (await response.json().catch(() => ({}))) as {
          readonly ok?: boolean;
          readonly signatureUrl?: string | null;
          readonly error?: string;
        };
        if (cancelled) return;
        if (response.ok && body.ok === true) {
          setSavedUrl(body.signatureUrl ?? null);
          // No signature yet → open the pad straight away so they can sign.
          setShowPad(!body.signatureUrl);
        } else {
          setError(body.error ?? "Your signature could not be loaded.");
          setShowPad(true);
        }
      } catch {
        if (!cancelled) {
          setError(NETWORK_MESSAGE);
          setShowPad(true);
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  function position(event: React.PointerEvent<HTMLCanvasElement>) {
    const rect = event.currentTarget.getBoundingClientRect();
    return {
      x: ((event.clientX - rect.left) / rect.width) * CANVAS_WIDTH,
      y: ((event.clientY - rect.top) / rect.height) * CANVAS_HEIGHT,
    };
  }

  function prepareContext(): CanvasRenderingContext2D | null {
    const canvas = canvasRef.current;
    if (!canvas) return null;
    const context = canvas.getContext("2d");
    if (!context) return null;
    context.lineWidth = 3;
    context.lineCap = "round";
    context.lineJoin = "round";
    context.strokeStyle = "#000";
    return context;
  }

  function clearCanvas() {
    canvasRef.current
      ?.getContext("2d")
      ?.clearRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);
    setHasDrawn(false);
  }

  async function save() {
    const canvas = canvasRef.current;
    if (!canvas) return;
    if (!hasDrawn) {
      setError("Draw your signature first.");
      return;
    }
    const dataUrl = canvas.toDataURL("image/png");
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      const response = await fetch("/api/staff/account/signature", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ dataUrl }),
      });
      const body = (await response.json().catch(() => ({}))) as {
        readonly ok?: boolean;
        readonly error?: string;
        readonly signatureUrl?: string | null;
      };
      if (!response.ok || body.ok !== true) {
        setError(body.error ?? "The signature could not be saved.");
        return;
      }
      setSavedUrl(body.signatureUrl ?? null);
      setNotice("Your signature was saved and will appear on report cards.");
      clearCanvas();
      // Collapse the signing area; the small saved preview is shown instead.
      setShowPad(false);
    } catch {
      setError(NETWORK_MESSAGE);
    } finally {
      setSaving(false);
    }
  }

  return (
    <Card id="my-signature">
      <CardHeader
        title="My signature"
        description="Draw your signature with your mouse, touchpad, or touchscreen. It will appear in black on every report card you submit."
      />
      <CardBody className="stack stack--sm">
        {error ? <Alert variant="error">{error}</Alert> : null}
        {notice ? <Alert variant="success">{notice}</Alert> : null}
        {loading ? (
          <p className="muted" role="status">
            Loading your signature…
          </p>
        ) : showPad ? (
          <>
            <canvas
              ref={canvasRef}
              width={CANVAS_WIDTH}
              height={CANVAS_HEIGHT}
              aria-label="Draw your signature here"
              style={{
                maxWidth: "100%",
                border: "1px dashed #999",
                touchAction: "none",
                cursor: "crosshair",
                background: "#fff",
              }}
              onPointerDown={(event) => {
                event.currentTarget.setPointerCapture(event.pointerId);
                const context = prepareContext();
                const point = position(event);
                if (!context) return;
                context.beginPath();
                context.moveTo(point.x, point.y);
                drawingRef.current = true;
                setHasDrawn(true);
              }}
              onPointerMove={(event) => {
                if (!drawingRef.current) return;
                const context = prepareContext();
                const point = position(event);
                if (!context) return;
                context.lineTo(point.x, point.y);
                context.stroke();
              }}
              onPointerUp={() => {
                drawingRef.current = false;
                canvasRef.current?.getContext("2d")?.closePath();
              }}
              onPointerCancel={() => {
                drawingRef.current = false;
                canvasRef.current?.getContext("2d")?.closePath();
              }}
            />

            <div className="cluster">
              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={clearCanvas}
                disabled={saving}
              >
                Clear
              </Button>
              <Button
                type="button"
                size="sm"
                loading={saving}
                disabled={!hasDrawn}
                onClick={() => void save()}
              >
                Save signature
              </Button>
              {savedUrl ? (
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  disabled={saving}
                  onClick={() => {
                    clearCanvas();
                    setError(null);
                    setNotice(null);
                    setShowPad(false);
                  }}
                >
                  Cancel
                </Button>
              ) : null}
            </div>
          </>
        ) : savedUrl ? (
          <div className="stack stack--sm">
            <p className="field__label">Current saved signature</p>
            <div
              style={{
                border: "1px solid var(--border)",
                borderRadius: 6,
                padding: "8px 12px",
                background: "#fff",
                maxWidth: "320px",
              }}
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={savedUrl}
                alt="Your saved signature"
                style={{
                  display: "block",
                  maxHeight: "60px",
                  maxWidth: "100%",
                  objectFit: "contain",
                }}
              />
            </div>
            <div>
              <Button
                type="button"
                size="sm"
                variant="secondary"
                onClick={() => {
                  clearCanvas();
                  setError(null);
                  setNotice(null);
                  setShowPad(true);
                }}
              >
                Edit signature
              </Button>
            </div>
          </div>
        ) : (
          <p className="muted">No signature saved yet.</p>
        )}
      </CardBody>
    </Card>
  );
}