"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";

import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { PasswordField, TextField } from "@/components/ui/form";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { isNetworkError, NETWORK_ERROR_MESSAGE } from "@/lib/network";

/**
 * Sign-in for the platform owner on /owner.
 *
 * This is deliberately separate from the school staff sign-in: an owner is a
 * platform-level identity and does not need a school membership. The browser
 * client writes the Supabase session cookie, then the server gate re-runs and
 * asks for the authenticator code (AAL2) when one is enrolled.
 */
export function OwnerSignIn() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!email.trim() || !password) {
      setError("Enter your owner email and password.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const supabase = createSupabaseBrowserClient();
      const { error: signInError } = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password,
      });
      if (signInError) {
        setBusy(false);
        setError(
          isNetworkError(signInError)
            ? NETWORK_ERROR_MESSAGE
            : "Sign-in failed. Check your email and password.",
        );
        return;
      }
      router.refresh();
    } catch (thrown) {
      setBusy(false);
      setError(
        isNetworkError(thrown)
          ? NETWORK_ERROR_MESSAGE
          : "Sign-in could not be completed. Try again.",
      );
    }
  }

  return (
    <Card>
      <CardHeader
        title="Platform owner sign-in"
        description="Use your own owner account. This is separate from school staff sign-in."
      />
      <CardBody>
        <form className="stack stack--sm" onSubmit={handleSubmit} noValidate>
          <TextField
            label="Owner email"
            name="email"
            type="email"
            autoComplete="username"
            required
            value={email}
            onChange={(event) => setEmail(event.target.value)}
          />
          <PasswordField
            label="Password"
            name="password"
            autoComplete="current-password"
            required
            value={password}
            onChange={(event) => setPassword(event.target.value)}
          />
          {error ? <Alert variant="error">{error}</Alert> : null}
          <div className="cluster">
            <Button type="submit" size="sm" loading={busy}>
              {busy ? "Signing in…" : "Sign in"}
            </Button>
          </div>
        </form>
      </CardBody>
    </Card>
  );
}
