import Link from "next/link";

import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { PageHeader } from "@/components/ui/page-header";
import { StatCard, StatGrid } from "@/components/ui/stat";
import {
  BookOpen,
  ClipboardList,
  GraduationCap,
} from "lucide-react";

import { classDisplayName } from "@/lib/school/subjects";

export interface TeacherClassSummary {
  readonly id: string;
  readonly name: string;
  readonly gesLevel: string | null;
  readonly isActive: boolean;
}

export interface TeacherSubjectSummary {
  readonly classId: string;
  readonly className: string;
  /** True when the teacher is the class teacher (all subjects in the class). */
  readonly allSubjects: boolean;
  readonly subjects: readonly {
    readonly id: string;
    readonly name: string;
    readonly code: string | null;
  }[];
}

export interface TeacherSchemeSummary {
  readonly completed: number;
  readonly uncompleted: number;
  readonly classCount: number;
}

export interface TeacherAttendanceSummary {
  readonly markedClasses: number;
  readonly totalClasses: number;
  readonly unmarkedClasses: number;
  readonly present: number;
  readonly notPresent: number;
}

export interface TeacherAssessmentSummary {
  readonly id: string;
  readonly name: string;
  readonly className: string;
  readonly subjectName: string | null;
  readonly assessedOn: string;
  readonly markedCount: number;
  readonly learnerCount: number;
  readonly pendingCount: number;
  readonly isActive: boolean;
}

export interface TeacherDashboardData {
  readonly classes: readonly TeacherClassSummary[];
  readonly subjects: readonly TeacherSubjectSummary[];
  readonly assessments: readonly TeacherAssessmentSummary[];
  readonly scheme: TeacherSchemeSummary;
  readonly attendance: TeacherAttendanceSummary;
  readonly assessmentMode: "custom" | "ges_standard" | null;
  readonly activeTerm: string | null;
  readonly loadError: string | null;
}

/**
 * Teacher home screen.
 *
 * Every figure comes from helpers that run on the signed-in teacher's own
 * session: classes and subjects through the gated `accessible_classes` and
 * `class_subjects` functions, and assessments through `can_access_class`.
 * Attendance lives in its own sidebar tab, not on this screen. A teacher never
 * receives a school-wide figure here, and no learner personal data is shown.
 */
export function TeacherDashboard({
  schoolName,
  data,
}: {
  readonly schoolName: string | null;
  readonly data: TeacherDashboardData;
}) {
  const isGes = data.assessmentMode === "ges_standard";
  const pendingMarks = data.assessments.reduce(
    (total, assessment) => total + assessment.pendingCount,
    0,
  );
  const schemeTotal = data.scheme.completed + data.scheme.uncompleted;
  // Only the current class is sent, so the card never repeats the class name.
  const currentSubjects = data.subjects[0] ?? null;
  const subjectCount =
    currentSubjects && !currentSubjects.allSubjects
      ? currentSubjects.subjects.length
      : 0;
  const description = data.activeTerm
    ? `Your classes and assessments — ${data.activeTerm}.`
    : "Your classes and assessments for today.";

  return (
    <div className="stack">
      <PageHeader
        title={`Welcome back, ${schoolName ?? "your school"}`}
        description={description}
      />

      {data.loadError ? (
        <Alert variant="error" role={null}>
          Some dashboard information could not be loaded. Refresh the page to
          try again.
        </Alert>
      ) : null}

      <StatGrid>
        <StatCard
          label="Marks to enter"
          value={isGes ? "GES" : pendingMarks}
          hint={isGes ? "use the GES score sheet" : "across recent assessments"}
          href="/dashboard/results"
        />
        <StatCard
          label="Attendance today"
          value={
            data.attendance.totalClasses === 0
              ? "?"
              : data.attendance.markedClasses === 0
                ? "Mark attendance"
                : `${data.attendance.present} present`
          }
          hint={
            data.attendance.totalClasses === 0
              ? "no active classes assigned"
              : data.attendance.markedClasses === 0
                ? "No attendance marked today"
                : `${data.attendance.notPresent} not present${data.attendance.unmarkedClasses > 0 ? ` ? ${data.attendance.unmarkedClasses} class${data.attendance.unmarkedClasses === 1 ? "" : "es"} still to mark` : ""}`
          }
          href="/dashboard/attendance"
        />
        <StatCard
          label="Scheme of work"
          value={`${data.scheme.completed}/${schemeTotal}`}
          hint={`${data.scheme.uncompleted} topic${data.scheme.uncompleted === 1 ? "" : "s"} left ? ${data.scheme.classCount} class${data.scheme.classCount === 1 ? "" : "es"}`}
          href="/dashboard/scheme"
        />
      </StatGrid>

      <div className="dashboard-grid">
        <Card>
          <CardHeader
            title="My classes"
            actions={
              <Badge variant="neutral">
                {data.classes.length} {data.classes.length === 1 ? "class" : "classes"}
              </Badge>
            }
          />
          <CardBody>
            {data.classes.length === 0 ? (
              <EmptyState
                icon={<BookOpen size={20} />}
                title="No classes assigned"
                description="Ask your administrator to assign a class to you."
              />
            ) : (
              <ul className="record-list">
                {data.classes.map((klass) => (
                  <li key={klass.id} className="record">
                    <div className="record__main">
                      <span className="record__title">{classDisplayName(klass.name, klass.gesLevel)}</span>
                      <div className="record__meta">
                        <Badge variant={klass.isActive ? "active" : "inactive"}>
                          {klass.isActive ? "Active" : "Inactive"}
                        </Badge>
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </CardBody>
        </Card>

        <Card>
          <CardHeader
            title="My subjects"
            actions={
              <Badge variant="neutral">
                {currentSubjects?.allSubjects
                  ? "All subjects"
                  : `${subjectCount} ${subjectCount === 1 ? "subject" : "subjects"}`}
              </Badge>
            }
          />
          <CardBody>
            {!currentSubjects ? (
              <EmptyState
                icon={<GraduationCap size={20} />}
                title="No subjects assigned"
                description="Ask your administrator to assign a subject to you."
              />
            ) : currentSubjects.allSubjects ? (
              <p className="muted">
                You are assigned to all subjects in {currentSubjects.className}.
              </p>
            ) : currentSubjects.subjects.length === 0 ? (
              <EmptyState
                icon={<GraduationCap size={20} />}
                title="No subjects assigned"
                description="Ask your administrator to assign a subject to you."
              />
            ) : (
              <ul className="record-list">
                {currentSubjects.subjects.map((subject) => (
                  <li key={subject.id} className="record">
                    <div className="record__main">
                      <span className="record__title">{subject.name}</span>
                      {subject.code ? (
                        <div className="record__meta">{subject.code}</div>
                      ) : null}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </CardBody>
        </Card>
      </div>

      <Card>
        <CardHeader
          title="Recent assessments"
          description="Marks you are responsible for in your assigned classes."
        />
        <CardBody>
          {isGes ? (
            <EmptyState
              icon={<ClipboardList size={20} />}
              title="Your school uses the GES framework"
              description="Open the GES score sheet to enter and review marks for your classes."
              actions={
                <Link
                  className="btn btn--secondary btn--sm"
                  href="/dashboard/results"
                >
                  Open score sheet
                </Link>
              }
            />
          ) : data.assessments.length === 0 ? (
            <EmptyState
              icon={<ClipboardList size={20} />}
              title="No recent assessments"
              description="When assessments are created for your classes, they will appear here."
              actions={
                <Link
                  className="btn btn--secondary btn--sm"
                  href="/dashboard/results"
                >
                  View assessments
                </Link>
              }
            />
          ) : (
            <ul className="record-list">
              {data.assessments.map((assessment) => (
                <li key={assessment.id} className="record">
                  <div className="record__main">
                    <span className="record__title">{assessment.name}</span>
                    <div className="record__meta">
                      <span>{assessment.className}</span>
                      {assessment.subjectName ? (
                        <span>· {assessment.subjectName}</span>
                      ) : null}
                      <span>· {assessment.assessedOn}</span>
                    </div>
                  </div>
                  <div className="record__actions">
                    <Badge
                      variant={
                        assessment.pendingCount === 0 ? "success" : "warning"
                      }
                    >
                      {assessment.markedCount}/{assessment.learnerCount} marked
                    </Badge>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </CardBody>
      </Card>
    </div>
  );
}