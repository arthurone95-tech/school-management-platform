import "server-only";

import type { NoticeItem, NoticeWriteInput } from "@/lib/notices/types";
import {
  NOTICE_ATTACHMENT_TTL_SECONDS,
  signedAssetUrl,
} from "@/lib/security/private-storage";
import type { createSupabaseServerClient } from "@/lib/supabase/server";

type ServerClient = Awaited<ReturnType<typeof createSupabaseServerClient>>;

export type NoticeResult =
  | { readonly ok: true; readonly notice: NoticeItem }
  | { readonly ok: false; readonly message: string; readonly code?: string };

export type NoticeDeleteResult =
  | { readonly ok: true }
  | { readonly ok: false; readonly message: string };

const NOTICE_COLUMNS =
  "id, category, title, description, attachment_url, attachment_name, attachment_content_type, published_on, status, audience, starts_on, ends_on, venue, rsvp_required, priority, created_at";

function friendlyError(error: { code?: string; message?: string } | null): string {
  if (error?.code === "23514" || error?.code === "23503") {
    return "One or more notice fields are invalid.";
  }
  if (error?.code === "42501") {
    return "You do not have permission to do that.";
  }
  return "The notice could not be saved.";
}

/** Lists notices for one category. RLS decides which statuses and audiences are visible. */
export async function listNotices(input: {
  readonly supabase: ServerClient;
  readonly schoolId: string;
  readonly category: string;
  readonly includeAudience: boolean;
}): Promise<NoticeItem[] | null> {
  const { supabase, schoolId, category, includeAudience } = input;

  const { data: rows, error } = await supabase
    .from("notices")
    .select(NOTICE_COLUMNS)
    .eq("school_id", schoolId)
    .eq("category", category)
    .order("published_on", { ascending: false })
    .order("created_at", { ascending: false });

  if (error || !rows) return null;

  const noticeIds = rows.map((row) => row.id as string);
  const [classLinksResult, classesResult] = await Promise.all([
    includeAudience && noticeIds.length > 0
      ? supabase
          .from("notice_audience_classes")
          .select("notice_id, class_id")
          .eq("school_id", schoolId)
          .in("notice_id", noticeIds)
      : Promise.resolve({ data: [] as Array<{ notice_id: string; class_id: string }>, error: null }),
    includeAudience
      ? supabase.from("classes").select("id, name").eq("school_id", schoolId)
      : Promise.resolve({ data: [] as Array<{ id: string; name: string }>, error: null }),
  ]);

  if (classLinksResult.error || classesResult.error) return null;

  const classNames = new Map(
    (classesResult.data ?? []).map((row) => [row.id as string, row.name as string]),
  );
  const byNotice = new Map<string, string[]>();
  for (const link of classLinksResult.data ?? []) {
    const noticeId = link.notice_id as string;
    const classId = link.class_id as string;
    const list = byNotice.get(noticeId) ?? [];
    list.push(classId);
    byNotice.set(noticeId, list);
  }

  // Attachments live in a private bucket: hand the reader short-lived signed
  // URLs, never the stored path or a permanent URL.
  const signedAttachments = new Map<string, string | null>();
  await Promise.all(
    rows.map(async (row) => {
      const stored = row.attachment_url as string | null;
      signedAttachments.set(
        row.id as string,
        stored
          ? await signedAssetUrl(supabase, stored, NOTICE_ATTACHMENT_TTL_SECONDS)
          : null,
      );
    }),
  );

  return rows.map((row) => {
    const classIds = byNotice.get(row.id as string) ?? [];
    return {
      id: row.id as string,
      category: row.category as NoticeItem["category"],
      title: row.title as string,
      description: row.description as string,
      attachmentUrl: signedAttachments.get(row.id as string) ?? null,
      attachmentName: (row.attachment_name as string | null) ?? null,
      attachmentContentType: (row.attachment_content_type as string | null) ?? null,
      publishedOn: row.published_on as string,
      status: row.status as NoticeItem["status"],
      audience: row.audience as NoticeItem["audience"],
      classIds,
      classNames: classIds
        .map((classId) => classNames.get(classId) ?? null)
        .filter((name): name is string => Boolean(name)),
      startsOn: (row.starts_on as string | null) ?? null,
      endsOn: (row.ends_on as string | null) ?? null,
      venue: (row.venue as string | null) ?? null,
      rsvpRequired: row.rsvp_required === true,
      priority: row.priority as NoticeItem["priority"],
      createdAt: row.created_at as string,
    };
  });
}

async function syncAudienceClasses(input: {
  readonly supabase: ServerClient;
  readonly schoolId: string;
  readonly noticeId: string;
  readonly classIds: readonly string[];
}): Promise<string | null> {
  const { supabase, schoolId, noticeId, classIds } = input;

  const { data: existing, error: readError } = await supabase
    .from("notice_audience_classes")
    .select("class_id")
    .eq("school_id", schoolId)
    .eq("notice_id", noticeId);

  if (readError) return readError.message;

  const existingIds = (existing ?? []).map((row) => row.class_id as string);
  const remove = existingIds.filter((id) => !classIds.includes(id));
  const add = classIds.filter((id) => !existingIds.includes(id));

  if (remove.length > 0) {
    const { error } = await supabase
      .from("notice_audience_classes")
      .delete()
      .eq("school_id", schoolId)
      .eq("notice_id", noticeId)
      .in("class_id", remove);
    if (error) return error.message;
  }

  if (add.length > 0) {
    const { error } = await supabase.from("notice_audience_classes").insert(
      add.map((classId) => ({
        notice_id: noticeId,
        school_id: schoolId,
        class_id: classId,
      })),
    );
    if (error) return error.message;
  }

  return null;
}

export async function createNotice(input: {
  readonly supabase: ServerClient;
  readonly schoolId: string;
  readonly userId: string;
  readonly values: NoticeWriteInput;
}): Promise<NoticeResult> {
  const { supabase, schoolId, userId, values } = input;

  const { data: row, error } = await supabase
    .from("notices")
    .insert({
      school_id: schoolId,
      category: values.category,
      title: values.title,
      description: values.description,
      attachment_url: values.attachmentUrl,
      attachment_name: values.attachmentName,
      attachment_content_type: values.attachmentContentType,
      published_on: values.publishedOn,
      status: values.status,
      audience: values.audience,
      starts_on: values.startsOn,
      ends_on: values.endsOn,
      venue: values.venue,
      rsvp_required: values.rsvpRequired,
      priority: values.priority,
      created_by: userId,
    })
    .select(NOTICE_COLUMNS)
    .single();

  if (error || !row) {
    return {
      ok: false,
      message: friendlyError(error),
      code: error?.code ?? undefined,
    };
  }

  const noticeId = row.id as string;
  const syncError = await syncAudienceClasses({
    supabase,
    schoolId,
    noticeId,
    classIds: values.classIds,
  });
  if (syncError) {
    // Do not leave a half-created notice behind if audience targeting fails.
    await supabase.from("notices").delete().eq("id", noticeId).eq("school_id", schoolId);
    return { ok: false, message: "The notice audience could not be saved." };
  }

  return {
    ok: true,
    notice: {
      id: noticeId,
      category: row.category as NoticeItem["category"],
      title: row.title as string,
      description: row.description as string,
      attachmentUrl: await signedAssetUrl(
        supabase,
        row.attachment_url as string | null,
        NOTICE_ATTACHMENT_TTL_SECONDS,
      ),
      attachmentName: (row.attachment_name as string | null) ?? null,
      attachmentContentType: (row.attachment_content_type as string | null) ?? null,
      publishedOn: row.published_on as string,
      status: row.status as NoticeItem["status"],
      audience: row.audience as NoticeItem["audience"],
      classIds: values.classIds,
      classNames: [],
      startsOn: (row.starts_on as string | null) ?? null,
      endsOn: (row.ends_on as string | null) ?? null,
      venue: (row.venue as string | null) ?? null,
      rsvpRequired: row.rsvp_required === true,
      priority: row.priority as NoticeItem["priority"],
      createdAt: row.created_at as string,
    },
  };
}

export async function updateNotice(input: {
  readonly supabase: ServerClient;
  readonly schoolId: string;
  readonly values: NoticeWriteInput;
}): Promise<NoticeResult> {
  const { supabase, schoolId, values } = input;
  if (!values.id) {
    return { ok: false, message: "Invalid notice." };
  }

  const { data: row, error } = await supabase
    .from("notices")
    .update({
      category: values.category,
      title: values.title,
      description: values.description,
      attachment_url: values.attachmentUrl,
      attachment_name: values.attachmentName,
      attachment_content_type: values.attachmentContentType,
      published_on: values.publishedOn,
      status: values.status,
      audience: values.audience,
      starts_on: values.startsOn,
      ends_on: values.endsOn,
      venue: values.venue,
      rsvp_required: values.rsvpRequired,
      priority: values.priority,
    })
    .eq("id", values.id)
    .eq("school_id", schoolId)
    .select(NOTICE_COLUMNS)
    .maybeSingle();

  if (error || !row) {
    return {
      ok: false,
      message: error ? friendlyError(error) : "That notice could not be found.",
      code: error?.code ?? undefined,
    };
  }

  const syncError = await syncAudienceClasses({
    supabase,
    schoolId,
    noticeId: values.id,
    classIds: values.classIds,
  });
  if (syncError) {
    return { ok: false, message: "The notice audience could not be saved." };
  }

  return {
    ok: true,
    notice: {
      id: values.id,
      category: row.category as NoticeItem["category"],
      title: row.title as string,
      description: row.description as string,
      attachmentUrl: await signedAssetUrl(
        supabase,
        row.attachment_url as string | null,
        NOTICE_ATTACHMENT_TTL_SECONDS,
      ),
      attachmentName: (row.attachment_name as string | null) ?? null,
      attachmentContentType: (row.attachment_content_type as string | null) ?? null,
      publishedOn: row.published_on as string,
      status: row.status as NoticeItem["status"],
      audience: row.audience as NoticeItem["audience"],
      classIds: values.classIds,
      classNames: [],
      startsOn: (row.starts_on as string | null) ?? null,
      endsOn: (row.ends_on as string | null) ?? null,
      venue: (row.venue as string | null) ?? null,
      rsvpRequired: row.rsvp_required === true,
      priority: row.priority as NoticeItem["priority"],
      createdAt: row.created_at as string,
    },
  };
}

export async function deleteNotice(input: {
  readonly supabase: ServerClient;
  readonly schoolId: string;
  readonly id: string;
}): Promise<NoticeDeleteResult> {
  const { supabase, schoolId, id } = input;
  const { data, error } = await supabase
    .from("notices")
    .delete()
    .eq("id", id)
    .eq("school_id", schoolId)
    .select("id")
    .maybeSingle();

  if (error) {
    return { ok: false, message: "The notice could not be deleted." };
  }
  if (!data) {
    return { ok: false, message: "That notice could not be found." };
  }
  return { ok: true };
}
