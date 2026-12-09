"use client";

import {
  useEffect,
  useState,
  type ChangeEvent,
  type FormEvent,
  type ReactNode,
} from "react";

import { ActionMenu, type ActionMenuItem } from "@/components/ui/action-menu";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { EmptyState } from "@/components/ui/empty-state";
import { Modal } from "@/components/ui/modal";
import { SelectField, TextField } from "@/components/ui/form";
import { formatCalendarDate } from "@/lib/domain/display";
import {
  NOTICE_AUDIENCES,
  NOTICE_CATEGORIES,
  NOTICE_PRIORITIES,
  NOTICE_STATUSES,
  type NoticeAudience,
  type NoticeCategory,
  type NoticeItem,
  type NoticePriority,
  type NoticeStatus,
} from "@/lib/notices/types";

const NETWORK_MESSAGE =
  "We could not reach the server. Check your connection and try again.";

const CATEGORY_META: Record<
  NoticeCategory,
  { readonly label: string; readonly description: string }
> = {
  news: {
    label: "News",
    description: "General developments and achievements around the school.",
  },
  announcement: {
    label: "Announcements",
    description: "Official instructions and important notices from the school.",
  },
  event: {
    label: "Events",
    description: "Upcoming activities and occasions for the school community.",
  },
};

const SINGULAR_LABELS: Record<NoticeCategory, string> = {
  news: "News item",
  announcement: "Announcement",
  event: "Event",
};

const STATUS_LABELS: Record<NoticeStatus, string> = {
  draft: "Draft",
  published: "Published",
  archived: "Archived",
};

const STATUS_VARIANTS: Record<NoticeStatus, "neutral" | "success" | "warning"> =
  {
    draft: "warning",
    published: "success",
    archived: "neutral",
  };

const AUDIENCE_LABELS: Record<NoticeAudience, string> = {
  everyone: "Everyone",
  teachers: "Teachers only",
  students: "Students only",
  classes: "Selected classes",
};

const PRIORITY_LABELS: Record<NoticePriority, string> = {
  normal: "Normal",
  important: "Important",
  urgent: "Urgent",
};

interface ClassOption {
  readonly id: string;
  readonly name: string;
}

interface NoticeFormState {
  readonly id: string;
  readonly category: NoticeCategory;
  readonly title: string;
  readonly description: string;
  readonly publishedOn: string;
  readonly status: NoticeStatus;
  readonly audience: NoticeAudience;
  readonly classIds: readonly string[];
  readonly startsOn: string;
  readonly endsOn: string;
  readonly venue: string;
  readonly rsvpRequired: boolean;
  readonly priority: NoticePriority;
  readonly attachmentUrl: string;
  readonly attachmentName: string;
  readonly attachmentContentType: string;
}

function today(): string {
  return new Date().toISOString().slice(0, 10);
}

function emptyForm(category: NoticeCategory): NoticeFormState {
  return {
    id: "",
    category,
    title: "",
    description: "",
    publishedOn: today(),
    status: "draft",
    audience: "everyone",
    classIds: [],
    startsOn: "",
    endsOn: "",
    venue: "",
    rsvpRequired: false,
    priority: "normal",
    attachmentUrl: "",
    attachmentName: "",
    attachmentContentType: "",
  };
}

function formFromNotice(notice: NoticeItem): NoticeFormState {
  return {
    id: notice.id,
    category: notice.category,
    title: notice.title,
    description: notice.description,
    publishedOn: notice.publishedOn,
    status: notice.status,
    audience: notice.audience,
    classIds: notice.classIds,
    startsOn: notice.startsOn ?? "",
    endsOn: notice.endsOn ?? "",
    venue: notice.venue ?? "",
    rsvpRequired: notice.rsvpRequired,
    priority: notice.priority,
    attachmentUrl: notice.attachmentUrl ?? "",
    attachmentName: notice.attachmentName ?? "",
    attachmentContentType: notice.attachmentContentType ?? "",
  };
}

function audienceLabel(
  notice: NoticeItem,
  classes: readonly ClassOption[],
): string {
  if (notice.audience !== "classes") {
    return AUDIENCE_LABELS[notice.audience];
  }
  if (notice.classNames.length > 0) {
    return `Selected classes: ${notice.classNames.join(", ")}`;
  }
  const names = notice.classIds
    .map((id) => classes.find((item) => item.id === id)?.name)
    .filter((name): name is string => Boolean(name));
  return names.length > 0
    ? `Selected classes: ${names.join(", ")}`
    : "Selected classes";
}

function readFile(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ""));
    reader.onerror = () => reject(new Error("The file could not be read."));
    reader.readAsDataURL(file);
  });
}

function requestBody(form: NoticeFormState): Record<string, unknown> {
  const isEvent = form.category === "event";
  const isAnnouncement = form.category === "announcement";
  return {
    ...(form.id ? { id: form.id } : {}),
    category: form.category,
    title: form.title,
    description: form.description,
    publishedOn: form.publishedOn,
    status: form.status,
    audience: form.audience,
    classIds: form.audience === "classes" ? form.classIds : [],
    startsOn: isEvent || isAnnouncement ? form.startsOn || null : null,
    endsOn: isEvent || isAnnouncement ? form.endsOn || null : null,
    venue: isEvent || isAnnouncement ? form.venue || null : null,
    rsvpRequired: isEvent && form.rsvpRequired,
    priority: isAnnouncement || isEvent ? form.priority : "normal",
    attachmentUrl: form.attachmentUrl || null,
    attachmentName: form.attachmentName || null,
    attachmentContentType: form.attachmentContentType || null,
  };
}

/** Shared Notice Board workspace for the staff management and student reading views. */
export function NoticeBoard({
  basePath,
  canManage,
  heading = "Notice Board",
  description = "School news, announcements and events in one place.",
  initialCategory = "news",
}: {
  readonly basePath: string;
  readonly canManage: boolean;
  readonly heading?: string;
  readonly description?: string;
  readonly initialCategory?: NoticeCategory;
}) {
  const [category, setCategory] = useState<NoticeCategory>(initialCategory);
  const [notices, setNotices] = useState<NoticeItem[] | null>(null);
  const [loadedKey, setLoadedKey] = useState<string | null>(null);
  const [refreshTick, setRefreshTick] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [classes, setClasses] = useState<readonly ClassOption[]>([]);
  const [form, setForm] = useState<NoticeFormState | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [detail, setDetail] = useState<NoticeItem | null>(null);
  const [deleting, setDeleting] = useState<NoticeItem | null>(null);

  const requestKey = `${category}|${refreshTick}`;
  const loading = loadedKey !== requestKey;

  useEffect(() => {
    if (!canManage) return;
    let cancelled = false;
    void (async () => {
      try {
        const response = await fetch("/api/staff/classes", {
          headers: { Accept: "application/json" },
        });
        const body = (await response.json().catch(() => ({}))) as {
          readonly classes?: Array<{ id: string; name: string }>;
        };
        if (!cancelled && response.ok) {
          setClasses(
            (body.classes ?? []).map((item) => ({
              id: item.id,
              name: item.name,
            })),
          );
        }
      } catch {
        // Class targeting will be unavailable with an inline message in the form.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [canManage]);

  useEffect(() => {
    let cancelled = false;

    void (async () => {
      try {
        const response = await fetch(`${basePath}?category=${category}`, {
          headers: { Accept: "application/json" },
        });
        const body = (await response.json().catch(() => ({}))) as {
          readonly ok?: boolean;
          readonly error?: string;
          readonly notices?: NoticeItem[];
        };
        if (cancelled) return;
        if (!response.ok || body.ok !== true || !body.notices) {
          setError(body.error ?? "Notices could not be loaded.");
          setNotices(null);
        } else {
          setError(null);
          setNotices(body.notices);
        }
        setLoadedKey(requestKey);
      } catch {
        if (!cancelled) {
          setError(NETWORK_MESSAGE);
          setNotices(null);
          setLoadedKey(requestKey);
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [basePath, category, requestKey]);

  function changeCategory(next: NoticeCategory) {
    setCategory(next);
    setSuccess(null);
  }

  async function saveNotice(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!form) return;
    setSaving(true);
    setFormError(null);

    try {
      const endpoint = form.id
        ? "/api/staff/notices/update"
        : "/api/staff/notices";
      const response = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(requestBody(form)),
      });
      const body = (await response.json().catch(() => ({}))) as {
        readonly ok?: boolean;
        readonly error?: string;
      };
      if (!response.ok || body.ok !== true) {
        setFormError(body.error ?? "The notice could not be saved.");
        return;
      }
      setForm(null);
      setDetail(null);
      setSuccess(form.id ? "Notice updated." : "Notice created.");
      setRefreshTick((value) => value + 1);
    } catch {
      setFormError(NETWORK_MESSAGE);
    } finally {
      setSaving(false);
    }
  }

  async function removeNotice() {
    if (!deleting) return;
    setSaving(true);
    setError(null);
    try {
      const response = await fetch("/api/staff/notices/update", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "delete", id: deleting.id }),
      });
      const body = (await response.json().catch(() => ({}))) as {
        readonly ok?: boolean;
        readonly error?: string;
      };
      if (!response.ok || body.ok !== true) {
        setError(body.error ?? "The notice could not be deleted.");
        return;
      }
      setDeleting(null);
      setDetail(null);
      setSuccess("Notice deleted.");
      setRefreshTick((value) => value + 1);
    } catch {
      setError(NETWORK_MESSAGE);
    } finally {
      setSaving(false);
    }
  }

  async function changeNoticeStatus(notice: NoticeItem, status: NoticeStatus) {
    if (!canManage || notice.status === status) return;
    setSaving(true);
    setError(null);
    try {
      const response = await fetch("/api/staff/notices/update", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          requestBody({ ...formFromNotice(notice), status }),
        ),
      });
      const body = (await response.json().catch(() => ({}))) as {
        readonly ok?: boolean;
        readonly error?: string;
      };
      if (!response.ok || body.ok !== true) {
        setError(body.error ?? "The notice status could not be changed.");
        return;
      }
      setDetail(null);
      setSuccess(
        status === "published" ? "Notice published." : "Notice archived.",
      );
      setRefreshTick((value) => value + 1);
    } catch {
      setError(NETWORK_MESSAGE);
    } finally {
      setSaving(false);
    }
  }

  function noticeActions(notice: NoticeItem): ActionMenuItem[] {
    const items: ActionMenuItem[] = [
      { label: "View details", onSelect: () => setDetail(notice) },
    ];
    if (!canManage) return items;
    items.push(
      {
        label: "Edit",
        disabled: saving,
        onSelect: () => {
          setForm(formFromNotice(notice));
          setFormError(null);
        },
      },
      notice.status === "published"
        ? {
            label: "Archive",
            disabled: saving,
            onSelect: () => void changeNoticeStatus(notice, "archived"),
          }
        : {
            label: "Publish",
            disabled: saving,
            onSelect: () => void changeNoticeStatus(notice, "published"),
          },
      {
        label: "Delete",
        tone: "danger",
        disabled: saving,
        onSelect: () => setDeleting(notice),
      },
    );
    return items;
  }

  async function uploadAttachment(file: File) {
    if (!form) return;
    setUploading(true);
    setFormError(null);
    try {
      const dataUrl = await readFile(file);
      const response = await fetch("/api/staff/notices/upload", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ dataUrl, name: file.name }),
      });
      const body = (await response.json().catch(() => ({}))) as {
        readonly ok?: boolean;
        readonly error?: string;
        readonly url?: string;
        readonly name?: string;
        readonly contentType?: string;
      };
      if (!response.ok || body.ok !== true || !body.url) {
        setFormError(body.error ?? "The attachment could not be uploaded.");
        return;
      }
      setForm((current) =>
        current
          ? {
              ...current,
              attachmentUrl: body.url as string,
              attachmentName: body.name ?? file.name,
              attachmentContentType: body.contentType ?? "",
            }
          : current,
      );
    } catch {
      setFormError(NETWORK_MESSAGE);
    } finally {
      setUploading(false);
    }
  }

  function toggleClass(id: string) {
    setForm((current) => {
      if (!current) return current;
      const selected = current.classIds.includes(id)
        ? current.classIds.filter((value) => value !== id)
        : [...current.classIds, id];
      return { ...current, classIds: selected };
    });
  }

  const currentlyShown = notices ?? [];
  const panelId = `notice-panel-${category}`;

  return (
    <div className="dashboard-shell stack">
      <div className="stack stack--sm">
        <PageHeading title={heading} description={description} />
      </div>

      <div
        className="notice-tabs"
        role="tablist"
        aria-label="Notice categories"
      >
        {NOTICE_CATEGORIES.map((value) => (
          <button
            key={value}
            id={`notice-tab-${value}`}
            type="button"
            role="tab"
            aria-selected={category === value}
            aria-controls={`notice-panel-${value}`}
            className={`notice-tab notice-tab--${value}${
              category === value ? " notice-tab--active" : ""
            }`}
            onClick={() => changeCategory(value)}
          >
            {CATEGORY_META[value].label}
          </button>
        ))}
      </div>

      <p className="muted" id={`notice-tab-${category}-description`}>
        {CATEGORY_META[category].description}
      </p>

      {error ? <Alert variant="error">{error}</Alert> : null}
      {success ? <Alert variant="success">{success}</Alert> : null}

      <div
        id={panelId}
        role="tabpanel"
        aria-labelledby={`notice-tab-${category}`}
        className="stack"
      >
        {canManage ? (
          <div className="cluster cluster--end">
            <Button
              variant="primary"
              size="sm"
              onClick={() => {
                setForm(emptyForm(category));
                setFormError(null);
              }}
            >
              Create New {SINGULAR_LABELS[category]}
            </Button>
          </div>
        ) : null}

        {loading ? (
          <p className="muted" role="status">
            Loading {CATEGORY_META[category].label.toLowerCase()}…
          </p>
        ) : currentlyShown.length === 0 ? (
          <EmptyState
            title={`No ${CATEGORY_META[category].label.toLowerCase()} yet`}
            description={
              canManage
                ? "Create the first item for this tab."
                : "Check back later for updates from the school."
            }
          />
        ) : (
          <div className="notice-list">
            {currentlyShown.map((notice) => {
              const hasImage = Boolean(
                notice.attachmentUrl &&
                notice.attachmentContentType?.startsWith("image/"),
              );
              const audience = audienceLabel(notice, classes);
              const dateRange = `${formatCalendarDate(notice.startsOn, "—")} – ${formatCalendarDate(notice.endsOn, "—")}`;
              return (
                <Card
                  key={notice.id}
                  className={`notice-row notice-row--${notice.category}${
                    hasImage ? " notice-row--with-image" : ""
                  }`}
                >
                  <div className="notice-row__layout">
                    {hasImage ? (
                      <img
                        className="notice-row__image"
                        src={notice.attachmentUrl ?? ""}
                        alt=""
                      />
                    ) : null}
                    <div className="notice-row__main">
                      <div className="notice-row__heading">
                        <h2 className="notice-row__title">{notice.title}</h2>
                        <time
                          className="notice-row__date"
                          dateTime={notice.publishedOn}
                        >
                          {formatCalendarDate(notice.publishedOn)}
                        </time>
                        {canManage ? (
                          <Badge variant={STATUS_VARIANTS[notice.status]}>
                            {STATUS_LABELS[notice.status]}
                          </Badge>
                        ) : null}
                        {notice.priority !== "normal" ? (
                          <Badge
                            variant={
                              notice.priority === "urgent"
                                ? "danger"
                                : "warning"
                            }
                          >
                            {PRIORITY_LABELS[notice.priority]}
                          </Badge>
                        ) : null}
                      </div>
                      <p className="notice-row__description">
                        {notice.description}
                      </p>
                      <dl className="notice-row__meta">
                        <div>
                          <dt>Audience</dt>
                          <dd title={audience}>{audience}</dd>
                        </div>
                        {notice.startsOn || notice.endsOn ? (
                          <div>
                            <dt>Dates</dt>
                            <dd title={dateRange}>{dateRange}</dd>
                          </div>
                        ) : null}
                        {notice.venue ? (
                          <div>
                            <dt>Venue</dt>
                            <dd title={notice.venue}>{notice.venue}</dd>
                          </div>
                        ) : null}
                        {notice.rsvpRequired ? (
                          <div>
                            <dt>RSVP</dt>
                            <dd>Required</dd>
                          </div>
                        ) : null}
                      </dl>
                    </div>
                    <div className="notice-row__actions">
                      <ActionMenu
                        label={`Actions for ${notice.title}`}
                        items={noticeActions(notice)}
                      />
                    </div>
                  </div>
                </Card>
              );
            })}
          </div>
        )}
      </div>

      <Modal
        open={form !== null}
        onClose={() => setForm(null)}
        title={form?.id ? "Edit notice" : "Create notice"}
        description={
          form ? CATEGORY_META[form.category].description : undefined
        }
        size="lg"
      >
        {form ? (
          <form className="stack" onSubmit={saveNotice}>
            {formError ? <Alert variant="error">{formError}</Alert> : null}
            <TextField
              label="Title"
              required
              maxLength={160}
              value={form.title}
              onChange={(event) =>
                setForm({ ...form, title: event.target.value })
              }
            />
            <div className="field">
              <label className="field__label" htmlFor="notice-description">
                Description{" "}
                <span className="field__required" aria-hidden="true">
                  *
                </span>
              </label>
              <textarea
                id="notice-description"
                className="field__input"
                rows={5}
                maxLength={5000}
                required
                value={form.description}
                onChange={(event) =>
                  setForm({ ...form, description: event.target.value })
                }
              />
            </div>
            <div className="form-grid">
              <TextField
                label="Publication date"
                type="date"
                required
                value={form.publishedOn}
                onChange={(event) =>
                  setForm({ ...form, publishedOn: event.target.value })
                }
              />
              <SelectField
                label="Status"
                value={form.status}
                onChange={(event) =>
                  setForm({
                    ...form,
                    status: event.target.value as NoticeStatus,
                  })
                }
                options={NOTICE_STATUSES.map((value) => ({
                  value,
                  label: STATUS_LABELS[value],
                }))}
              />
            </div>
            <SelectField
              label="Audience"
              value={form.audience}
              onChange={(event) =>
                setForm({
                  ...form,
                  audience: event.target.value as NoticeAudience,
                })
              }
              options={NOTICE_AUDIENCES.map((value) => ({
                value,
                label: AUDIENCE_LABELS[value],
              }))}
            />
            {form.audience === "classes" ? (
              <fieldset className="notice-class-picker">
                <legend className="field__label">Select classes</legend>
                {classes.length === 0 ? (
                  <p className="muted">No active classes are available.</p>
                ) : (
                  <div className="notice-class-options">
                    {classes.map((item) => (
                      <label key={item.id} className="notice-class-option">
                        <input
                          type="checkbox"
                          checked={form.classIds.includes(item.id)}
                          onChange={() => toggleClass(item.id)}
                        />
                        <span>{item.name}</span>
                      </label>
                    ))}
                  </div>
                )}
              </fieldset>
            ) : null}

            {form.category === "announcement" || form.category === "event" ? (
              <div className="form-grid">
                <TextField
                  label={
                    form.category === "event"
                      ? "Start date"
                      : "Start date (optional)"
                  }
                  type="date"
                  required={form.category === "event"}
                  value={form.startsOn}
                  onChange={(event) =>
                    setForm({ ...form, startsOn: event.target.value })
                  }
                />
                <TextField
                  label={
                    form.category === "event"
                      ? "End date"
                      : "End date (optional)"
                  }
                  type="date"
                  required={form.category === "event"}
                  value={form.endsOn}
                  onChange={(event) =>
                    setForm({ ...form, endsOn: event.target.value })
                  }
                />
                <TextField
                  label={
                    form.category === "event" ? "Venue" : "Venue (optional)"
                  }
                  required={form.category === "event"}
                  maxLength={160}
                  value={form.venue}
                  onChange={(event) =>
                    setForm({ ...form, venue: event.target.value })
                  }
                />
                <SelectField
                  label="Priority"
                  value={form.priority}
                  onChange={(event) =>
                    setForm({
                      ...form,
                      priority: event.target.value as NoticePriority,
                    })
                  }
                  options={NOTICE_PRIORITIES.map((value) => ({
                    value,
                    label: PRIORITY_LABELS[value],
                  }))}
                />
              </div>
            ) : null}
            {form.category === "event" ? (
              <label className="notice-checkbox">
                <input
                  type="checkbox"
                  checked={form.rsvpRequired}
                  onChange={(event) =>
                    setForm({ ...form, rsvpRequired: event.target.checked })
                  }
                />
                <span>Require RSVP / registration</span>
              </label>
            ) : null}

            <div className="stack stack--sm">
              <span className="field__label">Image or attachment</span>
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp,application/pdf"
                disabled={uploading}
                onChange={(event: ChangeEvent<HTMLInputElement>) => {
                  const file = event.target.files?.[0];
                  if (file) void uploadAttachment(file);
                }}
              />
              {uploading ? (
                <p className="muted">Uploading attachment…</p>
              ) : null}
              {form.attachmentUrl ? (
                <div className="cluster">
                  {form.attachmentContentType?.startsWith("image/") ? (
                    <img
                      src={form.attachmentUrl}
                      alt="Selected attachment preview"
                      className="notice-attachment-preview"
                    />
                  ) : null}
                  <a
                    href={form.attachmentUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="link"
                  >
                    {form.attachmentName || "Open attachment"}
                  </a>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() =>
                      setForm({
                        ...form,
                        attachmentUrl: "",
                        attachmentName: "",
                        attachmentContentType: "",
                      })
                    }
                  >
                    Remove
                  </Button>
                </div>
              ) : null}
            </div>

            <div className="cluster cluster--end">
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setForm(null)}
                disabled={saving}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                size="sm"
                loading={saving}
                disabled={uploading}
              >
                {form.id ? "Save changes" : "Create notice"}
              </Button>
            </div>
          </form>
        ) : null}
      </Modal>

      <Modal
        open={detail !== null}
        onClose={() => setDetail(null)}
        title={detail?.title ?? "Notice"}
        description={
          detail ? formatCalendarDate(detail.publishedOn) : undefined
        }
        size="md"
        footer={
          detail && canManage ? (
            <div className="cluster cluster--end">
              <Button
                variant="secondary"
                size="sm"
                onClick={() => {
                  setForm(formFromNotice(detail));
                  setDetail(null);
                }}
              >
                Edit
              </Button>
              <Button variant="ghost" size="sm" onClick={() => setDetail(null)}>
                Close
              </Button>
            </div>
          ) : undefined
        }
      >
        {detail ? (
          <div className="stack stack--sm">
            <div className="cluster cluster--tight">
              {canManage ? (
                <Badge variant={STATUS_VARIANTS[detail.status]}>
                  {STATUS_LABELS[detail.status]}
                </Badge>
              ) : null}
              <Badge variant="info">
                {CATEGORY_META[detail.category].label}
              </Badge>
              {detail.priority !== "normal" ? (
                <Badge
                  variant={detail.priority === "urgent" ? "danger" : "warning"}
                >
                  {PRIORITY_LABELS[detail.priority]}
                </Badge>
              ) : null}
            </div>
            <p className="notice-detail__description">{detail.description}</p>
            <dl className="profile-fields">
              <ProfileField label="Audience">
                {audienceLabel(detail, classes)}
              </ProfileField>
              {detail.startsOn || detail.endsOn ? (
                <ProfileField label="Dates">
                  {formatCalendarDate(detail.startsOn, "—")} –{" "}
                  {formatCalendarDate(detail.endsOn, "—")}
                </ProfileField>
              ) : null}
              {detail.venue ? (
                <ProfileField label="Venue">{detail.venue}</ProfileField>
              ) : null}
              {detail.rsvpRequired ? (
                <ProfileField label="RSVP">Required</ProfileField>
              ) : null}
            </dl>
            {detail.attachmentUrl ? (
              detail.attachmentContentType?.startsWith("image/") ? (
                <img
                  src={detail.attachmentUrl}
                  alt="Notice attachment"
                  className="notice-detail__image"
                />
              ) : (
                <a
                  href={detail.attachmentUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="link"
                >
                  {detail.attachmentName || "Open attachment"}
                </a>
              )
            ) : null}
          </div>
        ) : null}
      </Modal>

      <ConfirmDialog
        open={deleting !== null}
        title="Delete notice"
        message={`Delete “${deleting?.title ?? ""}”? This cannot be undone.`}
        loading={saving}
        onConfirm={() => void removeNotice()}
        onCancel={() => setDeleting(null)}
      />
    </div>
  );
}

function PageHeading({
  title,
  description,
}: {
  readonly title: string;
  readonly description: string;
}) {
  return (
    <div>
      <h1 className="page__title">{title}</h1>
      <p className="muted">{description}</p>
    </div>
  );
}

function ProfileField({
  label,
  children,
}: {
  readonly label: string;
  readonly children: ReactNode;
}) {
  return (
    <div className="profile-field">
      <dt className="profile-field__label">{label}</dt>
      <dd className="profile-field__value">{children}</dd>
    </div>
  );
}
