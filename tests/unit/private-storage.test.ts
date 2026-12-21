import { describe, expect, it } from "vitest";

import { storedAssetPath } from "@/lib/security/private-storage";

const SCHOOL = "aaaaaaaa-1111-4111-8111-111111111111";

describe("storedAssetPath", () => {
  it("keeps a bare object path", () => {
    expect(storedAssetPath(`${SCHOOL}/notice/file.png`)).toBe(
      `${SCHOOL}/notice/file.png`,
    );
  });

  it("extracts the path from a legacy public URL", () => {
    expect(
      storedAssetPath(
        `https://project.supabase.co/storage/v1/object/public/school-assets/${SCHOOL}/signature/a.png`,
      ),
    ).toBe(`${SCHOOL}/signature/a.png`);
  });

  it("extracts the path from a signed URL and drops the token", () => {
    expect(
      storedAssetPath(
        `https://project.supabase.co/storage/v1/object/sign/school-assets/${SCHOOL}/notice/b.pdf?token=secret`,
      ),
    ).toBe(`${SCHOOL}/notice/b.pdf`);
  });

  it("refuses URLs pointing at another bucket", () => {
    expect(
      storedAssetPath(
        `https://project.supabase.co/storage/v1/object/public/other-bucket/${SCHOOL}/x.png`,
      ),
    ).toBeNull();
  });

  it("refuses arbitrary external URLs", () => {
    expect(storedAssetPath("https://evil.example.com/avatar.png")).toBeNull();
  });

  it("refuses empty, absolute and traversal values", () => {
    expect(storedAssetPath(null)).toBeNull();
    expect(storedAssetPath("")).toBeNull();
    expect(storedAssetPath("/etc/passwd")).toBeNull();
    expect(storedAssetPath(`${SCHOOL}/../other/secret.png`)).toBeNull();
  });
});
