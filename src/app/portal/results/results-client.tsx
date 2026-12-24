"use client";

import { useEffect, useState } from "react";

import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { TerminalReportCard } from "@/components/reports/TerminalReportCard";
import type { TermReport } from "@/lib/server/term-report";

interface ReportSummary {
  readonly term_id: string;
  readonly term_name: string;
  readonly academic_year_name: string;
  readonly class_name: string;
  readonly average: number | null;
  readonly position: number | null;
}

export function PortalResultsClient() {
  const [reports, setReports] = useState<ReportSummary[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [selectedTermId, setSelectedTermId] = useState<string | null>(null);
  const [report, setReport] = useState<TermReport | null>(null);
  const [reportLoading, setReportLoading] = useState(false);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const response = await fetch("/api/portal/reports");
        const body = (await response.json().catch(() => ({}))) as {
          ok?: boolean;
          error?: string;
          reports?: ReportSummary[];
        };
        if (cancelled) return;
        if (!response.ok || !body.ok) {
          setError(body.error ?? "Reports could not be loaded.");
        } else {
          setReports(Array.isArray(body.reports) ? body.reports : []);
        }
      } catch {
        if (!cancelled) setError("We could not reach the server.");
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!selectedTermId) {
      return;
    }
    let cancelled = false;
    (async () => {
      setReportLoading(true);
      try {
        const response = await fetch("/api/portal/report", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ termId: selectedTermId }),
        });
        const body = (await response.json().catch(() => ({}))) as {
          ok?: boolean;
          report?: TermReport;
        };
        if (cancelled) return;
        if (response.ok && body.ok && body.report) {
          setReport(body.report);
        } else {
          setReport(null);
        }
      } catch {
        if (!cancelled) setReport(null);
      } finally {
        if (!cancelled) setReportLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [selectedTermId]);

  if (loading) {
    return (
      <div className="dashboard-shell stack" aria-busy="true">
        <p className="muted" role="status">Loading your results…</p>
      </div>
    );
  }

  if (error) {
    return (
      <div className="dashboard-shell stack">
        <Alert variant="error">{error}</Alert>
      </div>
    );
  }

  function downloadCsv() {
    const rows = [
      ["Term", "Academic year", "Class", "Average", "Position"],
      ...reports.map((r) => [
        r.term_name,
        r.academic_year_name,
        r.class_name,
        r.average ?? "",
        r.position ?? "",
      ]),
    ];
    const csv = rows
      .map((row) => row.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(","))
      .join("\n");
    const blob = new Blob([csv], { type: "text/csv" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "my-results.csv";
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="dashboard-shell stack">
      <Card>
        <CardHeader
          title="My results"
          actions={
            <Button size="sm" variant="secondary" onClick={downloadCsv}>
              Download CSV
            </Button>
          }
        />
        <CardBody>
          {reports.length === 0 ? (
            <p className="muted">No confirmed report cards yet.</p>
          ) : (
            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Term</th>
                    <th>Academic year</th>
                    <th>Class</th>
                    <th>Average</th>
                    <th>Position</th>
                    <th></th>
                  </tr>
                </thead>
                <tbody>
                  {reports.map((reportSummary) => (
                    <tr key={reportSummary.term_id}>
                      <td>{reportSummary.term_name}</td>
                      <td>{reportSummary.academic_year_name}</td>
                      <td>{reportSummary.class_name}</td>
                      <td>{reportSummary.average ?? "—"}</td>
                      <td>{reportSummary.position ?? "—"}</td>
                      <td>
                        <Button
                          size="sm"
                          variant="secondary"
                          onClick={() => setSelectedTermId(reportSummary.term_id)}
                        >
                          View
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardBody>
      </Card>

      {selectedTermId ? (
        <div className="modal-backdrop" onClick={() => setSelectedTermId(null)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            {reportLoading ? (
              <p className="muted" role="status">Loading report card…</p>
            ) : report ? (
              <>
                <TerminalReportCard
                  schoolName={report.schoolName}
                  studentName={report.learnerName}
                  className={report.className}
                  positionInClass={report.positionInClass}
                  nextTermBegins={report.nextTermBegins}
                  term={report.term}
                  academicYear={report.academicYear}
                  createdAt={new Date().toISOString()}
                  subjects={report.subjects.map((subject) => ({
                    name: subject.name,
                    classScore: subject.classScore,
                    examScore: subject.examScore,
                    totalScore: subject.totalScore,
                    position: subject.position,
                    remarks: subject.remarks,
                    grade: subject.grade,
                  }))}
                  attendance={report.attendance}
                  totalDays={report.totalDays}
                  conduct={report.conduct}
                  attitude={report.attitude}
                  interest={report.interest}
                  teacherRemarks={report.teacherRemarks}
                  headTeacherRemarks={report.headTeacherRemarks}
                  reportStatus={report.reportStatus}
                  bills={report.bills}
                  earlyYears={report.earlyYears}
                  teacherSignatureUrl={report.teacherSignatureUrl}
                />
                <div className="cluster">
                  <Button size="sm" onClick={() => window.print()}>Print</Button>
                  <Button size="sm" variant="ghost" onClick={() => setSelectedTermId(null)}>
                    Close
                  </Button>
                </div>
              </>
            ) : (
              <div className="stack stack--sm">
                <Alert variant="error">
                  The report card could not be loaded. Close this window and try
                  again.
                </Alert>
                <div className="cluster">
                  <Button size="sm" variant="ghost" onClick={() => setSelectedTermId(null)}>
                    Close
                  </Button>
                </div>
              </div>
            )}
          </div>
        </div>
      ) : null}
    </div>
  );
}