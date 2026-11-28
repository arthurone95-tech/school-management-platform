"use client";

import { useEffect, useState } from "react";

import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/page-header";
import { AUDIT_PAGE_SIZE, type AuditEventPage } from "@/lib/audit/types";
import {
  auditActionLabel,
  auditTableLabel,
  formatDateTime,
} from "@/lib/domain/display";

const NETWORK_MESSAGE =
  "We could not reach the server. Check your connection and try again.";

export function HistoryClient() {
  const [page, setPage] = useState(1);
  const [audit, setAudit] = useState<AuditEventPage | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      setLoading(true);
      try {
        const response = await fetch(`/api/staff/audit?page=${page}`, {
          headers: { Accept: "application/json" },
        });
        const payload = (await response.json().catch(() => ({}))) as {
          readonly ok?: boolean;
          readonly error?: string;
          readonly events?: AuditEventPage["events"];
          readonly page?: number;
          readonly total?: number;
        };
        if (cancelled) return;
        if (
          !response.ok ||
          payload.ok !== true ||
          !payload.events ||
          typeof payload.total !== "number"
        ) {
          setAudit(null);
          setError(payload.error ?? "The activity log could not be loaded.");
          return;
        }
        setAudit({
          events: payload.events,
          page: typeof payload.page === "number" ? payload.page : page,
          pageSize: AUDIT_PAGE_SIZE,
          total: payload.total,
        });
        setError(null);
      } catch {
        if (!cancelled) {
          setAudit(null);
          setError(NETWORK_MESSAGE);
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [page]);

  const totalPages =
    audit && audit.total > 0
      ? Math.max(1, Math.ceil(audit.total / audit.pageSize))
      : 1;

  return (
    <div className="dashboard-shell stack">
      <PageHeader
        title="History"
        description="Recent activity in your school."
      />
      <Card>
        <CardHeader title="Activity log" />
        <CardBody className="stack stack--sm">
          {error ? <Alert variant="error">{error}</Alert> : null}
          {loading ? (
            <p className="muted" role="status">
              Loading history…
            </p>
          ) : audit && audit.events.length === 0 ? (
            <p className="muted">No activity recorded yet.</p>
          ) : (
            <>
              <div className="table-wrap">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Action</th>
                      <th>Actor</th>
                      <th>Table</th>
                      <th>Changed columns</th>
                      <th>When</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(audit?.events ?? []).map((event) => (
                      <tr key={event.id}>
                        <td>{auditActionLabel(event.action)}</td>
                        <td>{event.actorEmail ?? "Unknown"}</td>
                        <td>{auditTableLabel(event.targetTable)}</td>
                        <td>
                          {event.changedColumns.length === 0
                            ? "-"
                            : event.changedColumns.join(", ")}
                        </td>
                        <td>{formatDateTime(event.createdAt)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="cluster cluster--end">
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                >
                  Previous
                </Button>
                <span className="muted">
                  Page {page} of {totalPages}
                </span>
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={page >= totalPages}
                  onClick={() => setPage((p) => p + 1)}
                >
                  Next
                </Button>
              </div>
            </>
          )}
        </CardBody>
      </Card>
    </div>
  );
}
