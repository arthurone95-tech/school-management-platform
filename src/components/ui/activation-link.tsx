"use client";

import { useId, useState } from "react";

import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";

/**
 * Shows a one-time activation link with a copy button.
 *
 * The link is a credential, so it is only shown where it was issued and is
 * never logged. Copying uses the Clipboard API; when the browser blocks it the
 * reader is told to select and copy the link manually instead.
 */
export function ActivationLink({
  link,
  label = "Activation link",
}: {
  readonly link: string;
  readonly label?: string;
}) {
  const linkId = useId();
  const [copied, setCopied] = useState(false);
  const [copyError, setCopyError] = useState<string | null>(null);

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
      setCopyError(null);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
      setCopyError(
        "Copying is not available in this browser. Select the link and copy it manually.",
      );
    }
  }

  return (
    <div className="stack stack--sm">
      <label className="field__label" htmlFor={linkId}>
        {label}
      </label>
      <div className="cluster">
        <input
          id={linkId}
          className="field__input mono"
          readOnly
          value={link}
          onFocus={(event) => event.currentTarget.select()}
        />
        <Button
          type="button"
          variant="secondary"
          onClick={() => void handleCopy()}
        >
          {copied ? "Copied" : "Copy link"}
        </Button>
      </div>
      {copyError ? <Alert variant="warning">{copyError}</Alert> : null}
    </div>
  );
}
