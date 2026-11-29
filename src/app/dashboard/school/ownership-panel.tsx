"use client";

import { useEffect, useState, type FormEvent } from "react";

import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { EmptyState } from "@/components/ui/empty-state";
import { TextField } from "@/components/ui/form";
import { Modal } from "@/components/ui/modal";
import type {
  OwnershipPanel as OwnershipPanelData,
  SchoolAdministratorSummary,
} from "@/lib/administration/types";

const NETWORK_MESSAGE =
  "We could not reach the server. Check your connection and try again.";

type ActionResult =
  | { readonly ok: true }
  | { readonly ok: false; readonly message: string };

async function postJson(url: string, body: unknown): Promise<ActionResult> {
  let response: Response;
  try {
    response = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
  } catch {
    return { ok: false, message: NETWORK_MESSAGE };
  }
  const payload = (await response.json().catch(() => ({}))) as {
    readonly ok?: boolean;
    readonly error?: string;
  };
  if (!response.ok || payload.ok !== true) {
    return {
      ok: false,
      message: payload.error ?? "The change could not be saved.",
    };
  }
  return { ok: true };
}

function displayName(person: {
  readonly firstName: string | null;
  readonly lastName: string | null;
  readonly email: string | null;
}): string {
  const name = [person.firstName, person.lastName]
    .filter((part): part is string => Boolean(part?.trim()))
    .join(" ")
    .trim();
  return name || person.email || "Unnamed member";
}

/** Owner-only administration panel; admins never receive this component. */
export function OwnershipPanel() {
  const [data, setData] = useState<OwnershipPanelData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [inviteOpen, setInviteOpen] = useState(false);
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteFirstName, setInviteFirstName] = useState("");
  const [inviteLastName, setInviteLastName] = useState("");
  const [inviting, setInviting] = useState(false);
  const [inviteError, setInviteError] = useState<string | null>(null);
  const [inviteLink, setInviteLink] = useState<string | null>(null);

  const [revokeTarget, setRevokeTarget] =
    useState<SchoolAdministratorSummary | null>(null);
  const [revoking, setRevoking] = useState(false);

  async function reload(): Promise<void> {
    try {
      const response = await fetch("/api/staff/ownership", {
        headers: { Accept: "application/json" },
      });
      const payload = (await response.json().catch(() => ({}))) as {
        readonly ok?: boolean;
        readonly error?: string;
        readonly ownership?: OwnershipPanelData;
      };
      if (!response.ok || payload.ok !== true || !payload.ownership) {
        setData(null);
        setError(payload.error ?? "The ownership details could not be loaded.");
        return;
      }
      setData(payload.ownership);
      setError(null);
    } catch {
      setData(null);
      setError(NETWORK_MESSAGE);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    // Defer the initial fetch to the next task so the effect does not set state
    // synchronously during mount. The timer is cleared if the panel unmounts.
    const timer = window.setTimeout(() => void reload(), 0);
    return () => window.clearTimeout(timer);
  }, []);

  async function handleInvite(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setInviting(true);
    setInviteError(null);
    setNotice(null);

    let response: Response;
    try {
      response = await fetch("/api/staff/invite", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: inviteEmail,
          role: "school_administrator",
          firstName: inviteFirstName || null,
          lastName: inviteLastName || null,
        }),
      });
    } catch {
      setInviting(false);
      setInviteError(NETWORK_MESSAGE);
      return;
    }

    const payload = (await response.json().catch(() => ({}))) as {
      readonly ok?: boolean;
      readonly error?: string;
      readonly activationLink?: string;
    };
    setInviting(false);
    if (!response.ok || payload.ok !== true || !payload.activationLink) {
      setInviteError(payload.error ?? "The invitation could not be created.");
      return;
    }

    setInviteLink(payload.activationLink);
    setInviteEmail("");
    setInviteFirstName("");
    setInviteLastName("");
    setNotice("Administrator invitation created.");
    await reload();
  }

  async function handleRevoke() {
    if (!revokeTarget) {
      return;
    }
    setRevoking(true);
    setNotice(null);
    const result = await postJson("/api/staff/members/status", {
      membershipId: revokeTarget.membershipId,
      action: "revoke",
    });
    setRevoking(false);
    if (!result.ok) {
      setError(result.message);
      return;
    }
    setRevokeTarget(null);
    setNotice("Administrator access revoked.");
    await reload();
  }

  function closeInvite() {
    setInviteOpen(false);
    setInviteError(null);
    setInviteLink(null);
  }

  return (
    <div id="ownership-administrators">
      <Card>
      <CardHeader
        title="Ownership & Administrators"
        description="School ownership is recorded on the school and cannot be changed here. Only the owner can invite or revoke school administrators."
      />
      <CardBody className="stack stack--sm">
        {notice ? <Alert variant="success">{notice}</Alert> : null}
        {error ? <Alert variant="error">{error}</Alert> : null}
        {loading ? (
          <p className="muted" role="status">
            Loading ownership details…
          </p>
        ) : data === null ? null : (
          <>
            <div className="record">
              <div className="record__main">
                <p className="record__title">School owner</p>
                <p className="record__meta">
                  {data.owner ? displayName(data.owner) : "No owner recorded"}
                  {data.owner?.email ? ` · ${data.owner.email}` : ""}
                </p>
              </div>
              <div className="record__actions">
                <Badge variant={data.owner?.status === "active" ? "active" : "inactive"}>
                  {data.owner?.status ?? "missing"}
                </Badge>
              </div>
            </div>

            <div className="cluster cluster--end">
              <Button
                type="button"
                size="sm"
                onClick={() => {
                  setNotice(null);
                  setInviteOpen(true);
                }}
              >
                Invite administrator
              </Button>
            </div>

            {data.administrators.length === 0 ? (
              <EmptyState
                title="No school administrators"
                description="Invite an administrator to share school administration with them."
              />
            ) : (
              <ul className="record-list">
                {data.administrators.map((administrator) => (
                  <li className="record" key={administrator.membershipId}>
                    <div className="record__main">
                      <p className="record__title">
                        {displayName(administrator)}
                      </p>
                      <p className="record__meta">
                        {administrator.email ?? "No email available"}
                      </p>
                    </div>
                    <div className="record__actions">
                      <Badge
                        variant={
                          administrator.status === "active"
                            ? "active"
                            : "inactive"
                        }
                      >
                        {administrator.status}
                      </Badge>
                      <Button
                        type="button"
                        size="sm"
                        variant="danger"
                        onClick={() => setRevokeTarget(administrator)}
                      >
                        Revoke
                      </Button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </>
        )}
      </CardBody>

      <Modal
        open={inviteOpen}
        onClose={closeInvite}
        title="Invite a school administrator"
        description="The invite link is single-use and expires. Share it directly with the recipient."
        footer={
          <div className="cluster cluster--end">
            <Button type="button" variant="ghost" size="sm" onClick={closeInvite}>
              Close
            </Button>
          </div>
        }
      >
        {inviteLink ? (
          <div className="stack stack--sm">
            <Alert variant="success">Administrator invitation created.</Alert>
            <label className="field__label" htmlFor="administrator-invite-link">
              Activation link
            </label>
            <input
              id="administrator-invite-link"
              className="field__input"
              readOnly
              value={inviteLink}
              onFocus={(event) => event.currentTarget.select()}
            />
          </div>
        ) : (
          <form className="stack stack--sm" onSubmit={handleInvite} noValidate>
            <TextField
              label="Administrator email"
              type="email"
              required
              value={inviteEmail}
              onChange={(event) => setInviteEmail(event.target.value)}
              error={inviteError}
            />
            <TextField
              label="First name (optional)"
              value={inviteFirstName}
              onChange={(event) => setInviteFirstName(event.target.value)}
            />
            <TextField
              label="Last name (optional)"
              value={inviteLastName}
              onChange={(event) => setInviteLastName(event.target.value)}
            />
            <div className="cluster cluster--end">
              <Button type="submit" loading={inviting}>
                {inviting ? "Creating…" : "Create invitation"}
              </Button>
            </div>
          </form>
        )}
      </Modal>

      <ConfirmDialog
        open={revokeTarget !== null}
        title="Revoke administrator access"
        message={`Revoke ${revokeTarget ? displayName(revokeTarget) : "this administrator"}'s access? Their membership is kept as a revoked record; no school or learner records are deleted.`}
        confirmLabel="Revoke access"
        loading={revoking}
        onConfirm={() => void handleRevoke()}
        onCancel={() => setRevokeTarget(null)}
      />
      </Card>
    </div>
  );
}
