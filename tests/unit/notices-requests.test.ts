import { describe, expect, it } from "vitest";

import {
  parseNoticeCategoryParam,
  parseNoticeIdInput,
  parseNoticeWriteInput,
} from "@/lib/notices/requests";

const CLASS_A = "11111111-1111-4111-8111-111111111111";
const CLASS_B = "22222222-2222-4222-8222-222222222222";

const base = {
  title: "  Term starts next week  ",
  description: "  All learners should report on Monday.  ",
  publishedOn: "2026-11-29",
  status: "published",
  audience: "everyone",
  classIds: [],
  startsOn: null,
  endsOn: null,
  venue: null,
  rsvpRequired: false,
  priority: "normal",
  attachmentUrl: null,
  attachmentName: null,
  attachmentContentType: null,
};

describe("parseNoticeWriteInput", () => {
  it("trims and accepts a news item", () => {
    const result = parseNoticeWriteInput({ ...base, category: "news" });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value.title).toBe("Term starts next week");
      expect(result.value.description).toBe("All learners should report on Monday.");
      expect(result.value.status).toBe("published");
    }
  });

  it("accepts an announcement with optional dates and priority", () => {
    const result = parseNoticeWriteInput({
      ...base,
      category: "announcement",
      startsOn: "2026-12-01",
      endsOn: "2026-12-02",
      venue: "School hall",
      priority: "important",
    });
    expect(result.ok).toBe(true);
  });

  it("accepts an event with RSVP", () => {
    const result = parseNoticeWriteInput({
      ...base,
      category: "event",
      startsOn: "2026-12-10",
      endsOn: "2026-12-10",
      venue: "Sports field",
      rsvpRequired: true,
      priority: "urgent",
    });
    expect(result.ok).toBe(true);
  });

  it("rejects an event without dates or a venue", () => {
    const result = parseNoticeWriteInput({
      ...base,
      category: "event",
      startsOn: "2026-12-10",
      endsOn: "2026-12-10",
    });
    expect(result).toEqual({
      ok: false,
      message: "Events require a start date, end date and venue.",
    });
  });

  it("rejects news with event-only fields", () => {
    const result = parseNoticeWriteInput({
      ...base,
      category: "news",
      venue: "School hall",
      priority: "important",
    });
    expect(result).toEqual({
      ok: false,
      message: "News does not use dates, a venue, RSVP or priority.",
    });
  });

  it("rejects an announcement with RSVP", () => {
    const result = parseNoticeWriteInput({
      ...base,
      category: "announcement",
      rsvpRequired: true,
    });
    expect(result).toEqual({
      ok: false,
      message: "Announcements do not use RSVP.",
    });
  });

  it("requires at least one class for a selected-class audience", () => {
    const result = parseNoticeWriteInput({
      ...base,
      category: "news",
      audience: "classes",
    });
    expect(result).toEqual({
      ok: false,
      message: "Select at least one class.",
    });
  });

  it("accepts selected classes and rejects them for other audiences", () => {
    const targeted = parseNoticeWriteInput({
      ...base,
      category: "news",
      audience: "classes",
      classIds: [CLASS_A, CLASS_B],
    });
    expect(targeted.ok).toBe(true);

    const invalid = parseNoticeWriteInput({
      ...base,
      category: "news",
      classIds: [CLASS_A],
    });
    expect(invalid).toEqual({
      ok: false,
      message: "Classes apply only to a selected-class audience.",
    });
  });

  it("rejects impossible dates and an end date before the start", () => {
    const impossible = parseNoticeWriteInput({
      ...base,
      category: "announcement",
      publishedOn: "2026-02-30",
    });
    expect(impossible).toEqual({
      ok: false,
      message: "Enter a valid publication date.",
    });

    const reversed = parseNoticeWriteInput({
      ...base,
      category: "event",
      startsOn: "2026-12-10",
      endsOn: "2026-12-09",
      venue: "Sports field",
    });
    expect(reversed).toEqual({
      ok: false,
      message: "The end date cannot be before the start date.",
    });
  });

  it("requires a valid id only when updating", () => {
    expect(parseNoticeIdInput({ id: CLASS_A })).toEqual({
      ok: true,
      value: { id: CLASS_A },
    });
    expect(parseNoticeIdInput({ id: "not-a-uuid" })).toEqual({
      ok: false,
      message: "Invalid notice.",
    });
  });

  it("parses the category query parameter", () => {
    expect(parseNoticeCategoryParam("announcement")).toBe("announcement");
    expect(parseNoticeCategoryParam("news")).toBe("news");
    expect(parseNoticeCategoryParam("event")).toBe("event");
    expect(parseNoticeCategoryParam("events")).toBeNull();
  });
});
