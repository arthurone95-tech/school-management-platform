"use client";

import { useEffect, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";

import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { TextField } from "@/components/ui/form";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { isNetworkError, NETWORK_ERROR_MESSAGE } from "@/lib/network";

/**
 * Second-factor step for the owner console.
 *
 * The owner has already signed in with their password (AAL1) and is on the
 * server-side owner allow-list; this form verifies their authenticator code so
 * the session reaches AAL2. The server still decides access on every request;
 * this is only the missing code entry, not an authorization boundary.
 */
export function OwnerMfaChallenge() {
  const router = useRouter();
  const [factorId, setFactorId] = useState<string | null>(null);
  const [code, setCode] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const supabase = createSupabaseBrowserClient();
      const { data, error: listError } = await supabase.auth.mfa.listFactors();
      if (cancelled) return;
      if (listError) {
        setError(
          isNetworkError(listError) ? NETWORK_ERROR_MESSAGE : listError.message,
        );
        setLoading(false);
        return;
      }
      const verified = (data?.totp ?? []).find(
        (factor) => factor.status === "verified",
      );
      if (!verified) {
        setError(
          "No authenticator app is enrolled for this account. Enrol one first.",
        );
      } else {
        setFactorId(verified.id);
      }
      setLoading(false);
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!factorId) return;
    if (!/^\d{6}$/.test(code.trim())) {
      setError("Enter the six-digit code from your authenticator app.");
      return;
    }
    setBusy(true);
    setError(null);
    const supabase = createSupabaseBrowserClient();
    const { error: verifyError } = await supabase.auth.mfa.challengeAndVerify({
      factorId,
      code: code.trim(),
    });
    if (verifyError) {
      setBusy(false);
      setError(
        isNetworkError(verifyError)
          ? NETWORK_ERROR_MESSAGE
          : verifyError.message,
      );
      return;
    }
    // The session cookie now carries AAL2; re-render the server gate.
    router.refresh();
  }

  return (
    <Card>
      <CardHeader
        title="Two-factor verification"
        description="Enter the six-digit code from your authenticator app to open the owner console."
      />
      <CardBody>
        {loading ? (
          <p className="muted" role="status">
            Loading your authenticator…
          </p>
        ) : (
          <form className="stack stack--sm" onSubmit={handleSubmit} noValidate>
            <TextField
              label="Authenticator code"
              name="code"
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={6}
              required
              value={code}
              onChange={(event) =>
                setCode(event.target.value.replace(/\D/g, "").slice(0, 6))
              }
            />
            {error ? <Alert variant="error">{error}</Alert> : null}
            <div className="cluster">
              <Button type="submit" size="sm" loading={busy} disabled={!factorId}>
                {busy ? "Verifying…" : "Verify and continue"}
              </Button>
            </div>
          </form>
        )}
      </CardBody>
    </Card>
  );
}
