"use client";

import { useState, useEffect, useRef } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectTrigger, SelectValue, SelectContent, SelectItem } from "@/components/ui/select";
import { useRouter } from "next/navigation";
import { Clipboard } from "lucide-react";

export function ReportIssuePage() {
  const router = useRouter();
  const [issue, setIssue] = useState("");
  const [affectedPage, setAffectedPage] = useState("");
  const [browser, setBrowser] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);
  const reduceMotionRef = useRef(window.matchMedia("(prefers-reduced-motion: reduce)"));

  // Detect browser on mount
  useEffect(() => {
    if (typeof window === "undefined") return;
    const ua = navigator.userAgent;
    // Simple browser detection
    if (/Chrome/.test(ua) && !/Edg/.test(ua)) setBrowser("Chrome");
    else if (/Safari/.test(ua) && !/Chrome/.test(ua)) setBrowser("Safari");
    else if (/Firefox/.test(ua)) setBrowser("Firefox");
    else if (/Edg/.test(ua)) setBrowser("Edge");
    else setBrowser("Other");
  }, []);

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!issue.trim() || !affectedPage.trim()) {
      setError("Please fill in both issue description and affected page.");
      return;
    }
    setLoading(true);
    setError(null);
    setSuccess(false);

    // Post to the API
    fetch("/api/admin/reports", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        schoolId: "", // will be filled by context or left for admin
        adminId: "", // admin's own id - but this is client-side, so we'll let admin fill it
        issue,
        affectedPage,
        browser,
        details: {},
      }),
    })
      .then((res) => res.json())
      .then((data) => {
        if (data.ok) {
          setSuccess(true);
          setIssue("");
          setAffectedPage("");
          setBrowser(null);
          // Redirect back after a moment
          setTimeout(() => router.replace("/dashboard"), 2000);
        } else {
          setError(data.error || "Failed to submit report.");
          setLoading(false);
        }
      })
      .catch(() => {
        setError("Network error. Please try again.");
        setLoading(false);
      });
  }

  return (
    <Dialog>
      <DialogContent className="max-w-lg w-full space-y-4">
        <DialogHeader>
          <DialogTitle>Report Technical Issue</DialogTitle>
          <DialogDescription>
            Help us improve the school management platform. Only school administrators
            will see this report. Do not include personal student information.
          </DialogDescription>
        </DialogHeader>

        {error && (
          <div className="bg-red-100 text-red-800 p-3 rounded-border mb-4 animate-bounce">
            {error}
          </div>
        )}

        {success && (
          <div className="bg-green-100 text-green-800 p-3 rounded-border mb-4 animate-bounce">
            <Clipboard className="mr-2 h-4 w-4" />
            <span>Report submitted successfully. Thank you!</span>
          </div>
        )}

        {!success && !error && (
          <form onSubmit={handleSubmit} className="space-y-4">
            <Input
              placeholder="Issue description..."
              value={issue}
              onChange={(e) => setIssue(e.target.value)}
              required
            />
            <Input
              placeholder="Affected page/screen (e.g., Academics > Examinations)"
              value={affectedPage}
              onChange={(e) => setAffectedPage(e.target.value)}
              required
            />
            <Select>
              <SelectTrigger>
                <SelectValue
                  placeholder="Browser (optional)"
                  className="flex items-center justify-between"
                >
                  <span>{browser ?? "Not detected"}</span>
                  <svg className="inline w-2.5 h-2.5 transition-transform duration-200" viewBox="0 0 24 24" fill="currentColor">
                    <path d="M6 9l6 6 6-6" />
                  </svg>
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="Chrome">Chrome</SelectItem>
                <SelectItem value="Safari">Safari</SelectItem>
                <SelectItem value="Firefox">Firefox</SelectItem>
                <SelectItem value="Edge">Edge</SelectItem>
                <SelectItem value="Other">Other</SelectItem>
              </SelectContent>
            </Select>

            <button
              type="submit"
              disabled={loading}
              className="w-full py-2.5 px-4 bg-primary-600 text-white rounded-border hover:bg-primary-700 disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {loading ? "Submitting…" : "Submit Report"}
            </button>
          </form>
        )}

        <div className="text-sm text-muted-foreground">
          <p className="text-xs">
            <strong>Privacy:</strong> Technical issues are recorded for school administration
            to resolve problems. <em>Do not include personal student information</em> in the
            issue description.
          </p>
          <p className="mt-2 text-xs">
            <strong>Notes:</strong> The more detail you provide (exact steps, what you were
            doing), the faster the issue can be resolved.
          </p>
        </div>
      </DialogContent>
    </Dialog>
  );
}