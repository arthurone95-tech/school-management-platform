"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import Link from "next/link";

import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { PasswordField } from "@/components/ui/form";
import { passwordRequirementText } from "@/lib/auth/password-policy";
import { site } from "@/config/site";
import { parseInvitationTokenFragment } from "@/lib/staff/invitations";
import { roleLabel } from "@/lib/staff/roles";

interface InvitationPreview {
  readonly email: string;
  readonly role: string;
  readonly expiresAt: string;
  readonly schoolName: string | null;
  readonly inviterIsPlatformOwner: boolean;
}

/** The URL fragment as an external store, so it is read without an effect. */
function subscribeToFragment(onChange: () => void): () => void {
  window.addEventListener("hashchange", onChange);
  return () => window.removeEventListener("hashchange", onChange);
}

function readFragment(): string {
  return window.location.hash;
}

/** `undefined` marks the pre-hydration render, when the fragment is unknown. */
function readServerFragment(): string | undefined {
  return undefined;
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === "object"
    ? (value as Record<string, unknown>)
    : null;
}

/**
 * Acceptance form for a shareable staff invitation (D-025).
 *
 * The token is read from the URL fragment (`#token=<hex>`), verified against
 * `/api/staff/invitations/preview`, then submitted with the chosen password to
 * `/api/staff/invitations/accept`. The credential is never written back into
 * the address bar by this app and is removed from browser history on success.
 * Only a hash of the token is stored server-side; it is never logged.
 */
export function JoinForm() {
  const fragment = useSyncExternalStore(
    subscribeToFragment,
    readFragment,
    readServerFragment,
  );
  const token =
    fragment === undefined ? null : parseInvitationTokenFragment(fragment);

  const [preview, setPreview] = useState<InvitationPreview | null>(null);
  const [invalidMessage, setInvalidMessage] = useState<string | null>(null);
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [accepted, setAccepted] = useState(false);

  useEffect(() => {
    if (!token) {
      return;
    }
    let cancelled = false;
    void (async () => {
      try {
        const response = await fetch("/api/staff/invitations/preview", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ token }),
        });
        const payload = asRecord(await response.json().catch(() => null));
        if (cancelled) {
          return;
        }
        if (response.ok && payload?.ok === true) {
          setPreview({
            email: String(payload.email ?? ""),
            role: String(payload.role ?? ""),
            expiresAt: String(payload.expiresAt ?? ""),
            schoolName:
              typeof payload.schoolName === "string"
                ? payload.schoolName
                : null,
            inviterIsPlatformOwner: payload.inviterIsPlatformOwner === true,
          });
          return;
        }
        if (typeof payload?.error === "string") {
          setInvalidMessage(payload.error);
        }
      } catch {
        if (!cancelled) {
          setInvalidMessage(
            "We could not reach the server. Check your connection and try again.",
          );
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [token]);

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!token) {
      return;
    }
    if (password !== confirmPassword) {
      setError("The two passwords do not match.");
      return;
    }
    setSubmitting(true);
    setError(null);

    try {
      const response = await fetch("/api/staff/invitations/accept", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ token, password }),
      });
      const payload = asRecord(await response.json().catch(() => null));

      if (response.ok && payload?.ok === true) {
        // Drop the credential from the address bar and history.
        window.history.replaceState(null, "", window.location.pathname);
        setPassword("");
        setAccepted(true);
        return;
      }

      setError(
        typeof payload?.error === "string"
          ? payload.error
          : "The password could not be set. Try again.",
      );
    } catch {
      setError(
        "We could not reach the server. Check your connection and try again.",
      );
    } finally {
      setSubmitting(false);
    }
  }

  const checking =
    accepted === false &&
    (fragment === undefined ||
      (token !== null && preview === null && invalidMessage === null));

  if (checking) {
    return (
      <p className="muted" role="status">
        Checking your invitation link…
      </p>
    );
  }

  if (accepted) {
    return (
      <div className="stack stack--sm">
        <Alert variant="success">
          Your account is ready. Sign in with your email address and new
          password.
        </Alert>
        <p>
          <Link href="/sign-in" className="link">
            Go to sign in
          </Link>
        </p>
      </div>
    );
  }

  if (preview === null) {
    return (
      <div className="stack stack--sm">
        <Alert variant="error">
          {invalidMessage ??
            "That invitation link is not valid, has expired, or has already been used."}
        </Alert>
        <p className="muted">
          Ask your school administrator for a new invitation link, then open it
          again.
        </p>
      </div>
    );
  }

  return (
    <form className="stack stack--sm" onSubmit={onSubmit} noValidate>
      <p>
        {preview.inviterIsPlatformOwner ? (
          <>
            <strong>{site.productName}</strong> has invited you
            {preview.schoolName ? (
              <>
                {" "}
                to join <strong>{preview.schoolName}</strong>
              </>
            ) : null}{" "}
            as <strong>{roleLabel(preview.role)}</strong>.
          </>
        ) : preview.schoolName ? (
          <>
            <strong>{preview.schoolName}</strong> has invited you to join as{" "}
            <strong>{roleLabel(preview.role)}</strong>.
          </>
        ) : (
          <>
            You have been invited to join as{" "}
            <strong>{roleLabel(preview.role)}</strong>.
          </>
        )}
      </p>

      <p className="muted">
        Set a password for <strong>{preview.email}</strong>. You will sign in
        with this email and password.
      </p>

      {preview.expiresAt ? (
        <p className="muted">
          This invitation expires on{" "}
          {new Date(preview.expiresAt).toLocaleString()}.
        </p>
      ) : null}

      {error ? <Alert variant="error">{error}</Alert> : null}

      <PasswordField
        label="Password"
        name="password"
        autoComplete="new-password"
        minLength={10}
        maxLength={128}
        hint={passwordRequirementText("staff")}
        required
        value={password}
        onChange={(event) => setPassword(event.target.value)}
      />

      <PasswordField
        label="Confirm password"
        name="confirmPassword"
        autoComplete="new-password"
        minLength={10}
        maxLength={128}
        required
        value={confirmPassword}
        onChange={(event) => setConfirmPassword(event.target.value)}
      />

      <div>
        <Button type="submit" loading={submitting}>
          {submitting ? "Saving…" : "Set password and activate account"}
        </Button>
      </div>
    </form>
  );
}
