import type { ReportCardSignOffSnapshot } from "@/lib/administration/types";

type RawSnapshot = Record<string, unknown>;

function text(value: unknown): string | null {
  return typeof value === "string" ? value : null;
}

/** Normalises the report-card API row into the camelCase component shape. */
export function readSignOffSnapshot(value: unknown): ReportCardSignOffSnapshot | null {
  if (typeof value !== "object" || value === null) {
    return null;
  }
  const row = value as RawSnapshot;
  const status = row["status"] === "confirmed" ? "confirmed" : "draft";
  const mode = row["sign_off_mode"];
  const headmasterSignatureUrl = text(row["headmaster_signature_url"]);
  const signatureAssetUrl = text(row["signature_asset_url"]);
  const hasSignature = Boolean(signatureAssetUrl ?? headmasterSignatureUrl);
  return {
    status,
    headmasterRemark: text(row["headmaster_remark"]),
    headmasterSignatureUrl,
    signOffMode:
      mode === "stamp"
        ? "stamp"
        : mode === "draw" || (mode === "image" && hasSignature)
          ? "draw"
          : null,
    signatoryName: text(row["signatory_name"]),
    signatoryTitle: text(row["signatory_title"]),
    signatureAssetUrl,
    confirmedAt: text(row["confirmed_at"]),
  };
}
