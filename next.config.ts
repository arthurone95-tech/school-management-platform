import type { NextConfig } from "next";

function supabaseHost(): string {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (!url) return "";
  try {
    return new URL(url).host;
  } catch {
    return "";
  }
}

/**
 * Content-Security-Policy, shipped in REPORT-ONLY mode first (Batch 1, Task 4).
 * Switch the header name to `Content-Security-Policy` once a week of reports is
 * clean (see docs/SECURITY_AND_PRIVACY.md).
 */
function contentSecurityPolicy(): string {
  const host = supabaseHost();
  const supabaseHttps = host ? `https://${host}` : "";
  const supabaseWss = host ? `wss://${host}` : "";
  const directives = [
    "default-src 'self'",
    // Next.js injects inline bootstrap scripts; dev also needs eval.
    "script-src 'self' 'unsafe-inline' 'unsafe-eval'",
    "style-src 'self' 'unsafe-inline'",
    "font-src 'self' data:",
    `img-src 'self' data: blob: ${supabaseHttps}`.trim(),
    `connect-src 'self' ${supabaseHttps} ${supabaseWss}`.trim(),
    "media-src 'self'",
    "object-src 'none'",
    "frame-ancestors 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "report-uri /api/csp-report",
  ];
  return directives.join("; ");
}

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  poweredByHeader: false,
  // exceljs (Excel template/import) is a server-only Node package. Keeping it
  // external avoids bundling its optional unzipper/S3 code paths.
  serverExternalPackages: ["exceljs"],
  // AGENTS.md is the project's hand-curated canonical instruction file; keep
  // `next dev` from managing a generated block inside it (Next 16.4 removes an
  // existing block on the next run, see node_modules/next/dist/docs/.
  agentRules: false,
  async headers() {
    const securityHeaders = [
      {
        key: "Strict-Transport-Security",
        value: "max-age=63072000; includeSubDomains",
      },
      { key: "X-Content-Type-Options", value: "nosniff" },
      { key: "X-Frame-Options", value: "DENY" },
      { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
      {
        key: "Permissions-Policy",
        value: "camera=(), microphone=(), geolocation=(), payment=()",
      },
      {
        key: "Content-Security-Policy-Report-Only",
        value: contentSecurityPolicy(),
      },
    ];

    return [
      { source: "/:path*", headers: securityHeaders },
      // Authenticated pages and API responses must never be cached.
      {
        source: "/api/:path*",
        headers: [{ key: "Cache-Control", value: "no-store" }],
      },
      {
        source: "/dashboard/:path*",
        headers: [{ key: "Cache-Control", value: "no-store" }],
      },
      {
        source: "/portal/:path*",
        headers: [{ key: "Cache-Control", value: "no-store" }],
      },
    ];
  },
};

export default nextConfig;
