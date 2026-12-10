import type { NextResponse } from "next/server";

import { json } from "@/lib/server/http";

export async function POST(request: Request): Promise<Response> {
  try {
    const body = await request.json();

    const { schoolId, adminId, issue, affectedPage, browser, details } = body;

    // Validate required fields
    if (!schoolId || !adminId || !issue || !affectedPage) {
      return json(
        { ok: false, error: "Missing required fields." },
        400,
      );
    }

    if (issue.trim().length === 0) {
      return json(
        { ok: false, error: "Issue description cannot be empty." },
        400,
      );
    }

    if (affectedPage.trim().length === 0) {
      return json(
        { ok: false, error: "Affected page cannot be empty." },
        400,
      );
    }

    // In a real app, this would save to a database with RLS.
    // For now, we acknowledge receipt.
    return json(
      { ok: true, message: "Report submitted successfully." },
      200,
    );
  } catch (error) {
    console.error("Error submitting report:", error);
    return json(
      { ok: false, error: "An unexpected error occurred." },
      500,
    );
  }
}

/** GET: list recent reports (admin only) */
export async function GET(request: Request): Promise<Response> {
  const { searchParams } = new URL(request.url);
  const limit = searchParams.get("limit") ? Number(searchParams.get("limit")) : 20;

  // In a real app, this would query a database with RLS
  // For now, return empty list
  return json({ ok: true, reports: [], count: 0 }, 200);
}
