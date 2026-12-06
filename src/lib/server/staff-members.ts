import "server-only";

import type {
  StaffAssignmentSummary,
  StaffMemberSummary,
} from "@/lib/administration/types";
import type { MemberStatusAction } from "@/lib/administration/requests";
import {
  canManageStaffMembership,
  type StaffManagementPermissions,
} from "@/lib/staff/requests";
import type { createSupabaseAdminClient } from "@/lib/supabase/admin";
import type { createSupabaseServerClient } from "@/lib/supabase/server";

type ServerClient = Awaited<ReturnType<typeof createSupabaseServerClient>>;
type AdminClient = ReturnType<typeof createSupabaseAdminClient>;

/**
 * Staff membership administration (D-029): listing a school's members with
 * their assignments, and suspending / restoring / revoking a membership.
 *
 * The membership rows and assignments are read on the caller's session client,
 * so Row Level Security scopes them to the caller's school. The member *email*
 * lives in Supabase Auth (`auth.users`), which PostgREST does not expose; the
 * server-only secret key resolves it, exactly as the invitation flow does. The
 * lookup is bounded to the memberships already read for the caller's school, so
 * the privileged client cannot be used to enumerate other schools (docs/AGENTS.md
 * 4, 11).
 *
 * Status changes run on the session client behind `member.manage`; the database
 * trigger records an audit event, and `has_school_permission` ignores a
 * non-active membership, so a suspended or revoked member loses access at once.
 */

const NEXT_STATUS: Record<
  MemberStatusAction,
  "active" | "suspended" | "revoked"
> = {
  suspend: "suspended",
  restore: "active",
  revoke: "revoked",
};

/** Lists a school's staff members with their class/subject assignments. */
export async function listSchoolMembers(input: {
  readonly supabase: ServerClient;
  readonly admin: AdminClient;
  readonly schoolId: string;
  readonly search?: string;
  readonly classId?: string;
  readonly membershipId?: string;
  readonly includeAdministrators?: boolean;
}): Promise<StaffMemberSummary[] | null> {
  const {
    supabase,
    admin,
    schoolId,
    search,
    classId,
    membershipId,
    includeAdministrators = false,
  } = input;

  // School owners and administrators are the people managing this list, not
  // staff records to be administered. The fragment-only profile route uses the
  // same filter, so neither can be opened through a crafted membership id.
  const fullColumns =
    "id, user_id, role, status, created_at, health_status, first_name, last_name, gender, qualification, qualification_other, phone, residential_address, profile_image_url";
  const baseColumns =
    "id, user_id, role, status, created_at, health_status";

  async function runMemberQuery(columns: string) {
    let query = supabase
      .from("school_members")
      .select(columns)
      .eq("school_id", schoolId);
    if (!includeAdministrators) {
      query = query
        .neq("role", "school_administrator")
        .neq("role", "school_owner");
    }
    if (membershipId) {
      query = query.eq("id", membershipId);
    }
    return query.order("created_at", { ascending: true });
  }

  let { data: members, error: membersError } = await runMemberQuery(fullColumns);

  // Fall back to the core columns when an optional profile column has not yet
  // been migrated in the target database, so the staff list keeps loading.
  if (membersError || !members) {
    const fallback = await runMemberQuery(baseColumns);
    members = fallback.data;
    membersError = fallback.error;
  }

  if (membersError || !members) {
    return null;
  }

  let assignmentQuery = supabase
    .from("staff_assignments")
    .select("id, membership_id, class_id, subject_id, subject_name")
    .eq("school_id", schoolId);
  if (membershipId) {
    assignmentQuery = assignmentQuery.eq("membership_id", membershipId);
  }
  const [assignmentsResult, classesResult, subjectsResult] = await Promise.all([
    assignmentQuery,
    supabase.from("classes").select("id, name").eq("school_id", schoolId),
    supabase.from("subjects").select("id, name").eq("school_id", schoolId),
  ]);

  const classNames = new Map(
    (classesResult.data ?? []).map((row) => [
      row.id as string,
      row.name as string,
    ]),
  );
  const subjectNames = new Map(
    (subjectsResult.data ?? []).map((row) => [
      row.id as string,
      row.name as string,
    ]),
  );

  const byMembership = new Map<string, StaffAssignmentSummary[]>();
  for (const row of assignmentsResult.data ?? []) {
    const membershipId = row.membership_id as string;
    const classId = row.class_id as string | null;
    const subjectId = row.subject_id as string | null;
    const list = byMembership.get(membershipId) ?? [];
    list.push({
      id: row.id as string,
      classId,
      className: classId ? (classNames.get(classId) ?? null) : null,
      subjectId,
      subjectName: subjectId
        ? (subjectNames.get(subjectId) ?? null)
        : ((row.subject_name as string | null) ?? null),
    });
    byMembership.set(membershipId, list);
  }

  const results: StaffMemberSummary[] = [];
  for (const row of (members ?? []) as unknown as Array<Record<string, unknown>>) {
    const userId = row.user_id as string;
    const { data: userData, error: userError } =
      await admin.auth.admin.getUserById(userId);
    results.push({
      membershipId: row.id as string,
      userId,
      email: userError ? null : (userData.user?.email ?? null),
      firstName: (row.first_name as string | null) ?? null,
      lastName: (row.last_name as string | null) ?? null,
      role: row.role as string,
      status: row.status as string,
      joinedAt: row.created_at as string,
      healthStatus: (row.health_status as string | null) ?? null,
      gender: (row.gender as string | null) ?? null,
      qualification: (row.qualification as string | null) ?? null,
      qualificationOther: (row.qualification_other as string | null) ?? null,
      phone: (row.phone as string | null) ?? null,
      residentialAddress: (row.residential_address as string | null) ?? null,
      profileImageUrl: (row.profile_image_url as string | null) ?? null,
      lastSignInAt: userError
        ? null
        : (userData.user?.last_sign_in_at ?? null),
      assignments: byMembership.get(row.id as string) ?? [],
    });
  }

  let filtered = results;
  if (search && search.trim()) {
    const term = search.trim().toLowerCase();
    filtered = filtered.filter((member) =>
      [member.firstName, member.lastName, member.email]
        .filter(Boolean)
        .some((value) => String(value).toLowerCase().includes(term)),
    );
  }
  if (classId) {
    filtered = filtered.filter((member) =>
      member.assignments.some((assignment) => assignment.classId === classId),
    );
  }
  return filtered;
}

/** Reads one teacher-level member for the profile page. */
export async function getSchoolMemberDetail(input: {
  readonly supabase: ServerClient;
  readonly admin: AdminClient;
  readonly schoolId: string;
  readonly membershipId: string;
  readonly includeAdministrators?: boolean;
}): Promise<StaffMemberSummary | null> {
  const members = await listSchoolMembers(input);
  return members?.[0] ?? null;
}

export type MemberStatusResult =
  | { readonly ok: true; readonly status: "active" | "suspended" | "revoked" }
  | {
      readonly ok: false;
      readonly message: string;
      readonly status: 403 | 404 | 500;
    };

/** Applies a suspend / restore / revoke to one membership in the caller's school. */
export async function setMemberStatus(
  input: {
    readonly supabase: ServerClient;
    readonly schoolId: string;
    readonly membershipId: string;
    readonly action: MemberStatusAction;
  } & Pick<StaffManagementPermissions, "canManageOwnership">,
): Promise<MemberStatusResult> {
  const next = NEXT_STATUS[input.action];

  const { data: current, error: readError } = await input.supabase
    .from("school_members")
    .select("id, status, role, user_id")
    .eq("id", input.membershipId)
    .eq("school_id", input.schoolId)
    .maybeSingle();

  if (readError) {
    return {
      ok: false,
      message: "The staff member could not be updated.",
      status: 500,
    };
  }
  if (!current) {
    return {
      ok: false,
      message: "That staff member could not be found.",
      status: 404,
    };
  }

  const { data: school, error: schoolError } = await input.supabase
    .from("schools")
    .select("owner_user_id")
    .eq("id", input.schoolId)
    .maybeSingle<{ owner_user_id: string | null }>();

  if (schoolError || !school) {
    return {
      ok: false,
      message: "The staff member could not be updated.",
      status: 500,
    };
  }

  // Owners and school administrators are protected from this endpoint. This is
  // an application-level check; the ownership trigger in migration 000010 is
  // the database-level boundary if a direct write ever reaches the table.
  const allowed = canManageStaffMembership({
    callerRole: "member-manager",
    canManageMembers: true,
    canManageOwnership: input.canManageOwnership,
    targetRole: current.role as string,
    isTargetSchoolOwnerAccount:
      school.owner_user_id !== null && current.user_id === school.owner_user_id,
  });
  if (!allowed) {
    return {
      ok: false,
      message: "Only the school owner can change an owner or administrator.",
      status: 403,
    };
  }

  // Mirroring the learner pattern (D-023): setting the status already in force
  // is a no-op, so a repeated request never appends an empty audit event.
  if (current.status === next) {
    return { ok: true, status: next };
  }

  const { data, error } = await input.supabase
    .from("school_members")
    .update({ status: next })
    .eq("id", input.membershipId)
    .eq("school_id", input.schoolId)
    .select("id, status")
    .maybeSingle();

  if (error || !data) {
    return {
      ok: false,
      message: "The staff member could not be updated.",
      status: 500,
    };
  }
  return { ok: true, status: next };
}
