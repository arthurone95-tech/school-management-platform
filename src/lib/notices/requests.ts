import {
  NOTICE_AUDIENCES,
  NOTICE_CATEGORIES,
  NOTICE_PRIORITIES,
  NOTICE_STATUSES,
  type NoticeAudience,
  type NoticeCategory,
  type NoticePriority,
  type NoticeStatus,
  type NoticeWriteInput,
} from "@/lib/notices/types";

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const ALLOWED_ATTACHMENT_TYPES = new Set([
  "image/png",
  "image/jpeg",
  "image/webp",
  "application/pdf",
]);

type ParseResult<T> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly message: string };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function readString(body: Record<string, unknown>, key: string): string | null {
  const value = body[key];
  return typeof value === "string" ? value : null;
}

function cleanString(
  body: Record<string, unknown>,
  key: string,
  max: number,
): string | null {
  const raw = readString(body, key);
  if (raw === null) return null;
  const trimmed = raw.trim();
  return trimmed.length > 0 && trimmed.length <= max ? trimmed : null;
}

function optionalDate(
  body: Record<string, unknown>,
  key: string,
): string | null | undefined {
  if (!Object.prototype.hasOwnProperty.call(body, key)) return undefined;
  const raw = readString(body, key);
  if (raw === null || raw.trim() === "") return null;
  return validDate(raw.trim());
}

function validDate(raw: string): string | null {
  if (!DATE_PATTERN.test(raw)) return null;
  const date = new Date(`${raw}T00:00:00Z`);
  if (Number.isNaN(date.getTime())) return null;
  return date.toISOString().slice(0, 10) === raw ? raw : null;
}

function oneOf<T extends string>(
  value: unknown,
  values: readonly T[],
): value is T {
  return typeof value === "string" && (values as readonly string[]).includes(value);
}

function readClassIds(body: Record<string, unknown>): string[] | null {
  const raw = body["classIds"];
  if (!Array.isArray(raw)) return null;
  const ids: string[] = [];
  for (const value of raw) {
    if (typeof value !== "string" || !UUID_PATTERN.test(value.trim())) {
      return null;
    }
    const id = value.trim();
    if (!ids.includes(id)) ids.push(id);
  }
  return ids.length <= 100 ? ids : null;
}

export function parseNoticeCategoryParam(value: unknown): NoticeCategory | null {
  return oneOf(value, NOTICE_CATEGORIES) ? value : null;
}

/** Reads one notice id for an update or delete operation. */
export function parseNoticeIdInput(body: unknown): ParseResult<{ id: string }> {
  if (!isRecord(body)) {
    return { ok: false, message: "Invalid request body." };
  }
  const raw = readString(body, "id");
  if (raw === null || !UUID_PATTERN.test(raw.trim())) {
    return { ok: false, message: "Invalid notice." };
  }
  return { ok: true, value: { id: raw.trim() } };
}

/**
 * Validates the full Notice Board form for both create and update. Category-
 * irrelevant fields are rejected rather than silently stored, so the database
 * constraints and the form rules stay aligned.
 */
export function parseNoticeWriteInput(body: unknown): ParseResult<NoticeWriteInput> {
  if (!isRecord(body)) {
    return { ok: false, message: "Invalid request body." };
  }

  const idRaw = readString(body, "id");
  const id =
    idRaw === null || idRaw.trim() === ""
      ? undefined
      : UUID_PATTERN.test(idRaw.trim())
        ? idRaw.trim()
        : null;
  if (id === null) {
    return { ok: false, message: "Invalid notice." };
  }

  if (!oneOf(body["category"], NOTICE_CATEGORIES)) {
    return { ok: false, message: "Choose a valid category." };
  }
  const category = body["category"] as NoticeCategory;

  const title = cleanString(body, "title", 160);
  if (!title) {
    return { ok: false, message: "Enter a title of 160 characters or fewer." };
  }

  const description = cleanString(body, "description", 5000);
  if (!description) {
    return { ok: false, message: "Enter a description of 5000 characters or fewer." };
  }

  const publishedRaw = readString(body, "publishedOn");
  const publishedOn = publishedRaw ? validDate(publishedRaw.trim()) : null;
  if (!publishedOn) {
    return { ok: false, message: "Enter a valid publication date." };
  }

  const statusRaw = body["status"];
  const status: NoticeStatus = statusRaw === undefined ? "draft" : statusRaw as NoticeStatus;
  if (!oneOf(status, NOTICE_STATUSES)) {
    return { ok: false, message: "Choose a valid publication status." };
  }

  if (!oneOf(body["audience"], NOTICE_AUDIENCES)) {
    return { ok: false, message: "Choose a valid audience." };
  }
  const audience = body["audience"] as NoticeAudience;

  const classIds = readClassIds(body);
  if (classIds === null) {
    return { ok: false, message: "Choose valid classes for this notice." };
  }
  if (audience === "classes" && classIds.length === 0) {
    return { ok: false, message: "Select at least one class." };
  }
  if (audience !== "classes" && classIds.length > 0) {
    return { ok: false, message: "Classes apply only to a selected-class audience." };
  }

  const startsOn = optionalDate(body, "startsOn");
  const endsOn = optionalDate(body, "endsOn");
  if (startsOn === undefined || endsOn === undefined) {
    return { ok: false, message: "Enter valid dates for this notice." };
  }
  if (startsOn && endsOn && endsOn < startsOn) {
    return { ok: false, message: "The end date cannot be before the start date." };
  }

  const venue = cleanString(body, "venue", 160);
  if (readString(body, "venue") !== null && venue === null) {
    return { ok: false, message: "Enter a venue of 160 characters or fewer." };
  }

  const rsvpRequired = body["rsvpRequired"] === true;
  if (body["rsvpRequired"] !== undefined && typeof body["rsvpRequired"] !== "boolean") {
    return { ok: false, message: "Invalid RSVP setting." };
  }

  const priorityRaw = body["priority"];
  const priority: NoticePriority =
    priorityRaw === undefined || priorityRaw === ""
      ? "normal"
      : (priorityRaw as NoticePriority);
  if (!oneOf(priority, NOTICE_PRIORITIES)) {
    return { ok: false, message: "Choose a valid priority." };
  }

  const attachmentUrlRaw = readString(body, "attachmentUrl");
  const attachmentUrl =
    attachmentUrlRaw === null || attachmentUrlRaw.trim() === ""
      ? null
      : attachmentUrlRaw.trim();
  const attachmentName = cleanString(body, "attachmentName", 200);
  const attachmentContentTypeRaw = readString(body, "attachmentContentType");
  const attachmentContentType =
    attachmentContentTypeRaw === null || attachmentContentTypeRaw === ""
      ? null
      : attachmentContentTypeRaw;
  if (
    attachmentContentType !== null &&
    !ALLOWED_ATTACHMENT_TYPES.has(attachmentContentType)
  ) {
    return { ok: false, message: "That attachment type is not supported." };
  }
  if (attachmentUrl && !attachmentContentType) {
    return { ok: false, message: "The attachment type is missing." };
  }
  if (!attachmentUrl && (attachmentName || attachmentContentType)) {
    return { ok: false, message: "Upload an attachment before saving its details." };
  }
  if (
    attachmentUrl &&
    // Object path inside the private bucket: <school-id>/notice/<file>.
    !/^[0-9a-f-]+\/notice\/[A-Za-z0-9._-]+$/i.test(attachmentUrl) &&
    // Legacy public URL or a signed URL (the path is re-extracted on read).
    !/^\/storage\/v1\/object\/public\/school-assets\/[0-9a-f-]+\//i.test(attachmentUrl) &&
    !/^https?:\/\//i.test(attachmentUrl)
  ) {
    return { ok: false, message: "Invalid attachment URL." };
  }

  if (category === "news") {
    if (startsOn || endsOn || venue || rsvpRequired || priority !== "normal") {
      return {
        ok: false,
        message: "News does not use dates, a venue, RSVP or priority.",
      };
    }
  }
  if (category === "announcement" && rsvpRequired) {
    return { ok: false, message: "Announcements do not use RSVP." };
  }
  if (category === "event" && (!startsOn || !endsOn || !venue)) {
    return { ok: false, message: "Events require a start date, end date and venue." };
  }

  return {
    ok: true,
    value: {
      ...(id ? { id } : {}),
      category,
      title,
      description,
      attachmentUrl,
      attachmentName,
      attachmentContentType,
      publishedOn,
      status,
      audience,
      classIds,
      startsOn,
      endsOn,
      venue,
      rsvpRequired,
      priority,
    },
  };
}
