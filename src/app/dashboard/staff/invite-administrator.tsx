"use client";

import { useState, type FormEvent } from "react";

import { Alert } from "@/components/ui/alert";
import { ActivationLink } from "@/components/ui/activation-link";
import { Button } from "@/components/ui/button";
import { TextField } from "@/components/ui/form";
import { Modal } from "@/components/ui/modal";

const NETWORK_MESSAGE =
  "We could not reach the server. Check your connection and try again.";

/**
 * Owner-only action on the Staff page: invite a school administrator.
 *
 * It calls the same `/api/staff/invite` endpoint as the ownership panel on the
 * School settings page, with the administrator role fixed. The API repeats the
 * owner and permission checks, so this button is only a convenience; it is
 * never the access boundary.
 */
export function InviteAdministrator({
  onInvited,
}: {
  readonly onInvited?: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [email, setEmail] = useState("");
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [inviting, setInviting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [activationLink, setActivationLink] = useState<string | null>(null);

  function close() {
    setOpen(false);
    setError(null);
    setActivationLink(null);
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setInviting(true);
    setError(null);

    let response: Response;
    try {
      response = await fetch("/api/staff/invite", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email,
          role: "school_administrator",
          firstName: firstName || null,
          lastName: lastName || null,
        }),
      });
    } catch {
      setInviting(false);
      setError(NETWORK_MESSAGE);
      return;
    }

    const payload = (await response.json().catch(() => ({}))) as {
      readonly ok?: boolean;
      readonly error?: string;
      readonly activationLink?: string;
    };
    setInviting(false);
    if (!response.ok || payload.ok !== true || !payload.activationLink) {
      setError(payload.error ?? "The invitation could not be created.");
      return;
    }

    setActivationLink(payload.activationLink);
    setEmail("");
    setFirstName("");
    setLastName("");
    onInvited?.();
  }

  return (
    <>
      <Button
        variant="secondary"
        size="sm"
        onClick={() => {
          setOpen(true);
          setError(null);
          setActivationLink(null);
        }}
      >
        Invite administrator
      </Button>

      <Modal
        open={open}
        onClose={close}
        title="Invite a school administrator"
        description="The invite link is single-use and expires. Share it directly with the recipient."
        footer={
          <div className="cluster cluster--end">
            <Button type="button" variant="ghost" size="sm" onClick={close}>
              Close
            </Button>
          </div>
        }
      >
        {activationLink ? (
          <div className="stack stack--sm">
            <Alert variant="success">Administrator invitation created.</Alert>
            <ActivationLink link={activationLink} />
          </div>
        ) : (
          <form className="stack stack--sm" onSubmit={handleSubmit} noValidate>
            <TextField
              label="Administrator email"
              type="email"
              required
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              error={error}
            />
            <TextField
              label="First name (optional)"
              value={firstName}
              onChange={(event) => setFirstName(event.target.value)}
            />
            <TextField
              label="Last name (optional)"
              value={lastName}
              onChange={(event) => setLastName(event.target.value)}
            />
            <div className="cluster cluster--end">
              <Button type="submit" loading={inviting}>
                {inviting ? "Creating…" : "Create invitation"}
              </Button>
            </div>
          </form>
        )}
      </Modal>
    </>
  );
}
