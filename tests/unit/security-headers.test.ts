import { describe, expect, it } from "vitest";

import nextConfig from "../../next.config";

/**
 * Checks the security headers configured in next.config.ts (Batch 1, Task 4).
 */

async function headerMap(source: string): Promise<Map<string, string>> {
  const entries = (await nextConfig.headers?.()) ?? [];
  const entry = entries.find((item) => item.source === source);
  expect(entry, `no headers configured for ${source}`).toBeDefined();
  return new Map((entry?.headers ?? []).map((h) => [h.key, h.value]));
}

describe("security headers", () => {
  it("disables the framework fingerprint header", () => {
    expect(nextConfig.poweredByHeader).toBe(false);
  });

  it("sends the required headers on every route", async () => {
    const headers = await headerMap("/:path*");
    expect(headers.get("Strict-Transport-Security")).toBe(
      "max-age=63072000; includeSubDomains",
    );
    expect(headers.get("X-Content-Type-Options")).toBe("nosniff");
    expect(headers.get("X-Frame-Options")).toBe("DENY");
    expect(headers.get("Referrer-Policy")).toBe(
      "strict-origin-when-cross-origin",
    );
    expect(headers.get("Permissions-Policy")).toBe(
      "camera=(), microphone=(), geolocation=(), payment=()",
    );
  });

  it("ships the CSP in report-only mode first", async () => {
    const headers = await headerMap("/:path*");
    expect(headers.has("Content-Security-Policy")).toBe(false);
    const csp = headers.get("Content-Security-Policy-Report-Only") ?? "";
    expect(csp).toContain("default-src 'self'");
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).toContain("base-uri 'self'");
    expect(csp).toContain("form-action 'self'");
    expect(csp).toContain("object-src 'none'");
    expect(csp).toContain("img-src 'self' data: blob:");
    expect(csp).toContain("report-uri /api/csp-report");
  });

  it("marks API, dashboard and portal responses as no-store", async () => {
    for (const source of ["/api/:path*", "/dashboard/:path*", "/portal/:path*"]) {
      const headers = await headerMap(source);
      expect(headers.get("Cache-Control")).toBe("no-store");
    }
  });
});
