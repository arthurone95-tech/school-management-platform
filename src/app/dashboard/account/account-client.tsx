"use client";

import { useEffect, useRef, useState } from "react";

import { Alert } from "@/components/ui/alert";
import { ChangePasswordCard } from "@/components/account/change-password-card";
import { SignaturePad } from "@/components/account/signature-pad";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { TextField } from "@/components/ui/form";
import { Modal } from "@/components/ui/modal";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { formatDateTime } from "@/lib/domain/display";
import type { StaffMemberSummary } from "@/lib/administration/types";
import { roleLabel } from "@/lib/staff/roles";

const NETWORK_MESSAGE =
  "We could not reach the server. Check your connection and try again.";

function displayName(member: StaffMemberSummary): string {
  const name = [member.firstName, member.lastName].filter(Boolean).join(" ").trim();
  return name || member.email || "Unknown user";
}

function initials(member: StaffMemberSummary): string {
  const first = member.firstName?.charAt(0) ?? "";
  const last = member.lastName?.charAt(0) ?? "";
  if (first || last) return `${first}${last}`.toUpperCase();
  return (member.email ?? "?").charAt(0).toUpperCase();
}

export function AccountClient({
  schoolName,
  email,
}: {
  readonly schoolName: string | null;
  readonly email: string;
}) {
  const [member, setMember] = useState<StaffMemberSummary | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const [editing, setEditing] = useState(false);
  const [phone, setPhone] = useState("");
  const [residentialAddress, setResidentialAddress] = useState("");
  const [qualification, setQualification] = useState("");
  const [qualificationOther, setQualificationOther] = useState("");
  const [healthStatus, setHealthStatus] = useState("");
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [passwordModalOpen, setPasswordModalOpen] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  async function load() {
    setLoading(true);
    setError(null);
    try {
      const response = await fetch("/api/staff/account", {
        headers: { Accept: "application/json" },
      });
      const body = (await response.json().catch(() => ({}))) as {
        readonly ok?: boolean;
        readonly error?: string;
        readonly member?: StaffMemberSummary;
      };
      if (response.ok && body.ok === true && body.member) {
        setMember(body.member);
      } else {
        setError(body.error ?? "Your account could not be loaded.");
      }
    } catch {
      setError(NETWORK_MESSAGE);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const response = await fetch("/api/staff/account", {
          headers: { Accept: "application/json" },
        });
        const body = (await response.json().catch(() => ({}))) as {
          readonly ok?: boolean;
          readonly error?: string;
          readonly member?: StaffMemberSummary;
        };
        if (cancelled) return;
        if (response.ok && body.ok === true && body.member) {
          setMember(body.member);
        } else {
          setError(body.error ?? "Your account could not be loaded.");
        }
      } catch {
        if (!cancelled) setError(NETWORK_MESSAGE);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  function openEdit() {
    if (!member) return;
    setPhone(member.phone ?? "");
    setResidentialAddress(member.residentialAddress ?? "");
    setQualification(member.qualification ?? "");
    setQualificationOther(member.qualificationOther ?? "");
    setHealthStatus(member.healthStatus ?? "");
    setSaveError(null);
    setNotice(null);
    setEditing(true);
  }

  async function handleSave() {
    setSaving(true);
    setSaveError(null);
    try {
      const response = await fetch("/api/staff/account/update", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          phone,
          residentialAddress,
          qualification,
          qualificationOther,
          healthStatus,
        }),
      });
      const body = (await response.json().catch(() => ({}))) as {
        readonly ok?: boolean;
        readonly error?: string;
      };
      if (!response.ok || body.ok !== true) {
        setSaveError(body.error ?? "Your account could not be saved.");
        return;
      }
      setEditing(false);
      setNotice("Your account was updated.");
      await load();
    } catch {
      setSaveError(NETWORK_MESSAGE);
    } finally {
      setSaving(false);
    }
  }

  async function handleImageChange(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file || !member) return;
    if (!file.type.startsWith("image/")) {
      setSaveError("Choose an image file (PNG, JPEG, or WebP).");
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      setSaveError("The image must be 2 MB or smaller.");
      return;
    }

    setUploading(true);
    setSaveError(null);
    setNotice(null);

    try {
      const supabase = createSupabaseBrowserClient();
      const extension = file.name.split(".").pop()?.toLowerCase() || "png";
      const path = `${member.userId}/avatar/${Math.random()
        .toString(36)
        .slice(2)}.${extension}`;

      const { error: uploadError } = await supabase.storage
        .from("school-assets")
        .upload(path, file, { upsert: true });

      if (uploadError) {
        setSaveError(uploadError.message);
        return;
      }

      // Store the object path, not a public URL: the bucket is private and the
      // server signs a short-lived URL when the profile is read.
      const response = await fetch("/api/staff/account/update", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ profileImageUrl: path }),
      });
      const body = (await response.json().catch(() => ({}))) as {
        readonly ok?: boolean;
        readonly error?: string;
      };
      if (!response.ok || body.ok !== true) {
        setSaveError(body.error ?? "Your image could not be saved.");
        return;
      }
      setNotice("Profile image updated.");
      await load();
    } catch {
      setSaveError(NETWORK_MESSAGE);
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  }

  if (loading) {
    return (
      <div className="dashboard-shell stack" aria-busy="true">
        <p className="muted" role="status">Loading your account…</p>
      </div>
    );
  }

  if (error || !member) {
    return (
      <div className="dashboard-shell stack">
        <Alert variant="error">{error ?? "Your account could not be loaded."}</Alert>
      </div>
    );
  }

  const active = member.status === "active";

  return (
    <div className="dashboard-shell stack">
      {/* Modern, thin scrollbar for the assignments list */}
      <style>{`
        .assignments-scroll::-webkit-scrollbar {
          width: 8px;
        }
        .assignments-scroll::-webkit-scrollbar-track {
          background: transparent;
        }
        .assignments-scroll::-webkit-scrollbar-thumb {
          background: rgba(0, 0, 0, 0.2);
          border-radius: 8px;
        }
        .assignments-scroll::-webkit-scrollbar-thumb:hover {
          background: rgba(0, 0, 0, 0.35);
        }
        .assignments-scroll {
          scrollbar-width: thin;
          scrollbar-color: rgba(0, 0, 0, 0.2) transparent;
        }
      `}</style>

      {notice ? <Alert variant="success">{notice}</Alert> : null}
      {saveError ? <Alert variant="error">{saveError}</Alert> : null}

      <Card>
        <div className="profile-hero">
          {member.profileImageUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={member.profileImageUrl}
              alt=""
              className="profile-hero__avatar"
              style={{ objectFit: "cover" }}
            />
          ) : (
            <div className="profile-hero__avatar" aria-hidden="true">
              {initials(member)}
            </div>
          )}
          <div className="profile-hero__main">
            <h1 className="profile-hero__name">{displayName(member)}</h1>
            <p className="profile-hero__meta">
              <span className={`badge badge--${active ? "active" : "inactive"}`}>
                {active ? "Active" : member.status}
              </span>
              <span>{roleLabel(member.role)}</span>
              <span>{member.email ?? email}</span>
              <span>{schoolName ?? "School"}</span>
            </p>
          </div>
          <div className="cluster">
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              onChange={handleImageChange}
              style={{ display: "none" }}
            />
            <Button
              variant="secondary"
              size="sm"
              loading={uploading}
              onClick={() => fileInputRef.current?.click()}
            >
              {uploading ? "Uploading…" : "Upload image"}
            </Button>
            {!editing ? (
              <Button variant="primary" size="sm" onClick={openEdit}>
                Edit
              </Button>
            ) : null}
          </div>
        </div>
      </Card>

      {!editing ? (
        <div className="profile-grid" style={{ alignItems: "stretch" }}>
          <Card style={{ height: "100%" }}>
            <CardHeader title="Class and subject assignments" />
            <CardBody>
              {member.assignments.length === 0 ? (
                <p className="muted">No assignments recorded.</p>
              ) : (
                <div
                  className="table-wrap assignments-scroll"
                  style={{ maxHeight: "20rem", overflowY: "auto" }}
                >
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th>Class</th>
                        <th>Subject</th>
                      </tr>
                    </thead>
                    <tbody>
                      {member.assignments.map((assignment) => (
                        <tr key={assignment.id}>
                          <td>{assignment.className ?? "—"}</td>
                          <td>{assignment.subjectName ?? "—"}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </CardBody>
          </Card>

          <div className="stack stack--sm">
            <Card>
              <CardHeader title="Personal details" />
              <CardBody>
                <dl className="profile-fields">
                  <div className="profile-field">
                    <dt className="profile-field__label">Phone</dt>
                    <dd className="profile-field__value">
                      {member.phone ?? "Not recorded"}
                    </dd>
                  </div>
                  <div className="profile-field">
                    <dt className="profile-field__label">Residential address</dt>
                    <dd className="profile-field__value">
                      {member.residentialAddress ?? "Not recorded"}
                    </dd>
                  </div>
                  <div className="profile-field">
                    <dt className="profile-field__label">Health status</dt>
                    <dd className="profile-field__value">
                      {member.healthStatus ?? "Not recorded"}
                    </dd>
                  </div>
                </dl>
              </CardBody>
            </Card>

            <Card>
              <CardHeader title="Qualification" />
              <CardBody>
                <dl className="profile-fields">
                  <div className="profile-field">
                    <dt className="profile-field__label">Qualification</dt>
                    <dd className="profile-field__value">
                      {member.qualification ?? "Not recorded"}
                    </dd>
                  </div>
                  <div className="profile-field">
                    <dt className="profile-field__label">Details</dt>
                    <dd className="profile-field__value">
                      {member.qualificationOther ?? "Not recorded"}
                    </dd>
                  </div>
                </dl>
              </CardBody>
            </Card>
          </div>

          <Card style={{ height: "100%" }}>
            <CardHeader title="Account" />
            <CardBody>
              <dl className="profile-fields">
                <div className="profile-field">
                  <dt className="profile-field__label">Email</dt>
                  <dd className="profile-field__value">
                    {member.email ?? email}
                  </dd>
                </div>
                <div className="profile-field">
                  <dt className="profile-field__label">Role</dt>
                  <dd className="profile-field__value">{roleLabel(member.role)}</dd>
                </div>
                <div className="profile-field">
                  <dt className="profile-field__label">Status</dt>
                  <dd className="profile-field__value">
                    {member.status === "active" ? "Active" : member.status}
                  </dd>
                </div>
                <div className="profile-field">
                  <dt className="profile-field__label">Joined</dt>
                  <dd className="profile-field__value">
                    {formatDateTime(member.joinedAt)}
                  </dd>
                </div>
                <div className="profile-field">
                  <dt className="profile-field__label">Last sign-in</dt>
                  <dd className="profile-field__value">
                    {formatDateTime(member.lastSignInAt)}
                  </dd>
                </div>
              </dl>
              <div style={{ marginTop: "0.75rem" }}>
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={() => setPasswordModalOpen(true)}
                  style={{ borderWidth: "2px", fontWeight: 600 }}
                >
                  Change password
                </Button>
              </div>
            </CardBody>
          </Card>
        </div>
      ) : (
        <Card>
          <CardHeader title="Edit your account" />
          <CardBody>
            <div className="form-grid">
              <TextField
                label="Phone"
                name="phone"
                type="tel"
                value={phone}
                onChange={(event) => setPhone(event.target.value)}
              />
              <TextField
                label="Residential address"
                name="residentialAddress"
                value={residentialAddress}
                onChange={(event) => setResidentialAddress(event.target.value)}
              />
              <TextField
                label="Qualification"
                name="qualification"
                value={qualification}
                onChange={(event) => setQualification(event.target.value)}
              />
              <TextField
                label="Qualification details (optional)"
                name="qualificationOther"
                value={qualificationOther}
                onChange={(event) => setQualificationOther(event.target.value)}
              />
              <TextField
                label="Health status (optional)"
                name="healthStatus"
                value={healthStatus}
                onChange={(event) => setHealthStatus(event.target.value)}
              />
              {saveError ? <Alert variant="error">{saveError}</Alert> : null}
              <div className="cluster">
                <Button size="sm" loading={saving} onClick={() => void handleSave()}>
                  Save changes
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => setEditing(false)}
                >
                  Cancel
                </Button>
              </div>
            </div>
          </CardBody>
        </Card>
      )}

      {/* NEW: My Signature (teachers only) */}
      {member.role === "teacher" ? <SignaturePad /> : null}

      <Modal
        open={passwordModalOpen}
        onClose={() => setPasswordModalOpen(false)}
        title="Change password"
        size="md"
      >
        <div className="stack stack--sm">
          <ChangePasswordCard
            endpoint="/api/staff/account/password"
            audience="staff"
          />
          <div className="cluster" style={{ justifyContent: "flex-end" }}>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => setPasswordModalOpen(false)}
            >
              Close
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}