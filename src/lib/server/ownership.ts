import "server-only";

import type {
  OwnershipPanel,
  SchoolAdministratorSummary,
  SchoolOwnerSummary,
} from "@/lib/administration/types";
import type { createSupabaseAdminClient } from "@/lib/supabase/admin";
import type { createSupabaseServerClient } from "@/lib/supabase/server";

type ServerClient = Awaited<ReturnType<typeof createSupabaseServerClient>>;
type AdminClient = ReturnType<typeof createSupabaseAdminClient>;

interface OwnershipMemberRow {
  readonly id: string;
  readonly user_id: string;
  readonly role: string;
  readonly status: string;
  readonly created_at: string;
  readonly first_name: string | null;
  readonly last_name: string | null;
}

/**
 * Loads the owner-only Ownership & Administrators view.
 *
 * Membership rows are read on the caller's session client, so RLS still limits
 * the result to the caller's school. Email addresses live in Supabase Auth and
 * are resolved with the server-only client only for membership ids already
 * read from that school. The caller must have been authorized by
 * `ownership.manage` before this helper is called.
 */
export async function loadOwnershipPanel(input: {
  readonly supabase: ServerClient;
  readonly admin: AdminClient;
  readonly schoolId: string;
}): Promise<OwnershipPanel | null> {
  const { data: school, error: schoolError } = await input.supabase
    .from("schools")
    .select("owner_user_id")
    .eq("id", input.schoolId)
    .maybeSingle<{ owner_user_id: string | null }>();

  if (schoolError || !school) {
    return null;
  }

  const { data: members, error: membersError } = await input.supabase
    .from("school_members")
    .select(
      "id, user_id, role, status, created_at, first_name, last_name",
    )
    .eq("school_id", input.schoolId)
    .in("role", ["school_owner", "school_administrator"])
    .order("created_at", { ascending: true });

  if (membersError || !members) {
    return null;
  }

  const rows = members as unknown as readonly OwnershipMemberRow[];
  const emails = new Map<string, string | null>();
  await Promise.all(
    [...new Set(rows.map((row) => row.user_id))].map(async (userId) => {
      const { data, error } = await input.admin.auth.admin.getUserById(userId);
      emails.set(userId, error ? null : (data.user?.email ?? null));
    }),
  );

  function toSummary(row: OwnershipMemberRow): SchoolOwnerSummary {
    return {
      membershipId: row.id,
      userId: row.user_id,
      email: emails.get(row.user_id) ?? null,
      firstName: row.first_name,
      lastName: row.last_name,
      status: row.status,
      joinedAt: row.created_at,
    };
  }

  const ownerRow = rows.find(
    (row) =>
      row.role === "school_owner" &&
      row.user_id === school.owner_user_id,
  );
  const administratorRows = rows.filter(
    (row) => row.role === "school_administrator",
  );

  return {
    owner: ownerRow ? toSummary(ownerRow) : null,
    administrators: administratorRows.map(
      (row): SchoolAdministratorSummary => toSummary(row),
    ),
  };
}
