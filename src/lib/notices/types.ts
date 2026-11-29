export const NOTICE_CATEGORIES = ["news", "announcement", "event"] as const;
export type NoticeCategory = (typeof NOTICE_CATEGORIES)[number];

export const NOTICE_STATUSES = ["draft", "published", "archived"] as const;
export type NoticeStatus = (typeof NOTICE_STATUSES)[number];

export const NOTICE_AUDIENCES = [
  "everyone",
  "teachers",
  "students",
  "classes",
] as const;
export type NoticeAudience = (typeof NOTICE_AUDIENCES)[number];

export const NOTICE_PRIORITIES = ["normal", "important", "urgent"] as const;
export type NoticePriority = (typeof NOTICE_PRIORITIES)[number];

/** A Notice Board item returned by the staff or portal API. */
export interface NoticeItem {
  readonly id: string;
  readonly category: NoticeCategory;
  readonly title: string;
  readonly description: string;
  readonly attachmentUrl: string | null;
  readonly attachmentName: string | null;
  readonly attachmentContentType: string | null;
  readonly publishedOn: string;
  readonly status: NoticeStatus;
  readonly audience: NoticeAudience;
  readonly classIds: readonly string[];
  readonly classNames: readonly string[];
  readonly startsOn: string | null;
  readonly endsOn: string | null;
  readonly venue: string | null;
  readonly rsvpRequired: boolean;
  readonly priority: NoticePriority;
  readonly createdAt: string;
}

export interface NoticeWriteInput {
  readonly id?: string;
  readonly category: NoticeCategory;
  readonly title: string;
  readonly description: string;
  readonly attachmentUrl: string | null;
  readonly attachmentName: string | null;
  readonly attachmentContentType: string | null;
  readonly publishedOn: string;
  readonly status: NoticeStatus;
  readonly audience: NoticeAudience;
  readonly classIds: readonly string[];
  readonly startsOn: string | null;
  readonly endsOn: string | null;
  readonly venue: string | null;
  readonly rsvpRequired: boolean;
  readonly priority: NoticePriority;
}
