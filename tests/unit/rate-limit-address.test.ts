import { describe, expect, it } from "vitest";

import { clientAddressFromHeaders } from "@/lib/security/rate-limit";

function headers(values: Record<string, string>): Headers {
  return new Headers(values);
}

describe("clientAddressFromHeaders", () => {
  it("prefers the Vercel-provided address", () => {
    expect(
      clientAddressFromHeaders(
        headers({
          "x-vercel-forwarded-for": "203.0.113.7",
          "x-real-ip": "198.51.100.4",
          "x-forwarded-for": "10.0.0.1",
        }),
      ),
    ).toBe("203.0.113.7");
  });

  it("falls back to x-real-ip", () => {
    expect(
      clientAddressFromHeaders(
        headers({ "x-real-ip": "198.51.100.4", "x-forwarded-for": "10.0.0.1" }),
      ),
    ).toBe("198.51.100.4");
  });

  it("never trusts the first (client-supplied) x-forwarded-for value", () => {
    // A client can send: x-forwarded-for: 1.2.3.4, <real address added by proxy>
    expect(
      clientAddressFromHeaders(
        headers({ "x-forwarded-for": "1.2.3.4, 203.0.113.9" }),
      ),
    ).toBe("203.0.113.9");
  });

  it("takes the first entry of a comma-separated Vercel header", () => {
    expect(
      clientAddressFromHeaders(
        headers({ "x-vercel-forwarded-for": "203.0.113.7, 10.0.0.2" }),
      ),
    ).toBe("203.0.113.7");
  });

  it("returns a stable placeholder when no address is present", () => {
    expect(clientAddressFromHeaders(headers({}))).toBe("unknown");
  });
});
