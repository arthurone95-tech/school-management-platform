"use client";

import { useState } from "react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { PasswordField, TextField } from "@/components/ui/form";
import { useRouter } from "next/navigation";

/**
 * School sign-up form.
 *
 * Allows new schools to self-serve sign-up by creating a school account
 * and an owner auth account. The server generates the immutable school code;
 * the owner can see it in School settings after signing in.
 *
 * On success the user is redirected to the sign-in page and can immediately
 * sign in with the provided email and password.
 */
export function SignupForm() {
  const [schoolName, setSchoolName] = useState("");
  const [adminEmail, setAdminEmail] = useState("");
  const [adminPassword, setAdminPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const router = useRouter();

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    setLoading(true);

    if (typeof schoolName !== "string" || schoolName.trim().length < 2) {
      setError("School name must be at least 2 characters.");
      setLoading(false);
      return;
    }
    if (typeof adminEmail !== "string" || adminEmail.trim().length < 6) {
      setError("Administrator email must be at least 6 characters.");
      setLoading(false);
      return;
    }
    if (typeof adminPassword !== "string" || adminPassword.trim().length < 6) {
      setError("Administrator password must be at least 6 characters.");
      setLoading(false);
      return;
    }
    if (adminPassword !== confirmPassword) {
      setError("The two passwords do not match.");
      setLoading(false);
      return;
    }

    setLoading(true);
    try {
      const response = await fetch("/api/signup", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          schoolName: schoolName.trim(),
          adminEmail: adminEmail.trim(),
          adminPassword: adminPassword.trim(),
        }),
      });

      const responseJson = (await response.json()) as {
        ok: boolean;
        needsEmailVerification?: boolean;
        error?: string;
        message?: string;
      };

      if (!response.ok || !responseJson.ok) {
        const errorMsg = responseJson.error ?? "Sign-up could not be completed.";
        setError(errorMsg);
        setLoading(false);
        return;
      }

      // Sign-up successful - redirect to sign-in.
      // The generated school code is shown in School settings after sign-in.
      router.replace("/sign-in");
    } catch {
      setError("Could not reach the server. Check your connection and try again.");
      setLoading(false);
    }
  }

  return (
    <form
      className="stack stack--sm"
      onSubmit={handleSubmit}
      noValidate
    >
      {error && (
        <Alert variant="error" role={null}>
          {error}
        </Alert>
      )}

      <TextField
        label="School name"
        name="schoolName"
        placeholder="e.g. ABC Academy"
        value={schoolName}
        onChange={(e) => setSchoolName(e.target.value)}
        required
      />

      <TextField
        label="Administrator email"
        name="adminEmail"
        placeholder="admin@your-school.example"
        value={adminEmail}
        onChange={(e) => setAdminEmail(e.target.value)}
        type="email"
        required
      />

      <PasswordField
        label="Administrator password"
        name="adminPassword"
        autoComplete="new-password"
        placeholder="e.g. TempPass123!"
        value={adminPassword}
        onChange={(e) => setAdminPassword(e.target.value)}
        hint="Minimum 6 characters"
        required
      />

      <PasswordField
        label="Confirm password"
        name="confirmPassword"
        autoComplete="new-password"
        placeholder="Repeat the password"
        value={confirmPassword}
        onChange={(e) => setConfirmPassword(e.target.value)}
        required
      />

      <div>
        <Button type="submit" disabled={loading} className="w-full">
          {loading ? "Creating..." : "Create school account"}
        </Button>
      </div>
    </form>
  );
}