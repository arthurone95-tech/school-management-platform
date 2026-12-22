"use client";

import { useEffect, useState } from "react";
import Link from "next/link";

import { Alert } from "@/components/ui/alert";
import { PageHeader } from "@/components/ui/page-header";
import { formatDateTime } from "@/lib/domain/display";
import { planLabel } from "@/lib/school/plans";

interface LicenceRow {
  readonly id: string;
  readonly schoolId: string;
  readonly schoolName: string;
  readonly schoolCode: string;
  readonly planName: string;
  readonly learnerLimit: number | null;
  readonly expiresOn: string | null;
  readonly amountPaid: number | null;
  readonly currency: string;
  readonly paymentReference: string | null;
  readonly note: string | null;
  readonly createdAt: string;
}

export default function OwnerLicenceHistoryPage() {
  const [rows, setRows] = useState<LicenceRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const response = await fetch("/api/owner/licences", { cache: "no-store" });
        const data = (await response.json().catch(() => ({}))) as {
          readonly ok?: boolean;
          readonly error?: string;
          readonly licences?: LicenceRow[];
        };
        if (cancelled) return;
        if (!response.ok || data.ok !== true) {
          setError(data.error ?? "Licence history could not be loaded.");
          return;
        }
        setRows(data.licences ?? []);
      } catch {
        if (!cancelled) setError("Licence history could not be loaded.");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <main className="page" id="main">
      <div className="dashboard-shell stack">
        <PageHeader
          title="Licence history"
          description="The most recent 100 licence changes recorded per school, newest first."
        />

        {error ? <Alert variant="error">{error}</Alert> : null}
        {!rows && !error ? (
          <p className="muted" role="status">
            Loading licence history…
          </p>
        ) : null}
        {rows && rows.length === 0 ? (
          <div className="owner-empty">No licence changes recorded yet.</div>
        ) : null}

        {rows && rows.length > 0 ? (
          <div className="owner-table-wrap">
            <table className="owner-table">
              <thead>
                <tr>
                  <th>When</th>
                  <th>School</th>
                  <th>Plan</th>
                  <th>Limit</th>
                  <th>Expires</th>
                  <th>Payment</th>
                  <th>Note</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={row.id}>
                    <td>{formatDateTime(row.createdAt)}</td>
                    <td>
                      <Link className="link" href={`/owner/schools/${row.schoolId}`}>
                        {row.schoolName}
                      </Link>
                      {row.schoolCode ? (
                        <span className="muted"> ({row.schoolCode})</span>
                      ) : null}
                    </td>
                    <td>{planLabel(row.planName)}</td>
                    <td>{row.learnerLimit ?? "No limit"}</td>
                    <td>{row.expiresOn ?? "—"}</td>
                    <td>
                      {row.amountPaid !== null
                        ? `${row.currency} ${row.amountPaid}`
                        : "—"}
                      {row.paymentReference ? (
                        <div className="muted">{row.paymentReference}</div>
                      ) : null}
                    </td>
                    <td>{row.note ?? "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : null}
      </div>
    </main>
  );
}
