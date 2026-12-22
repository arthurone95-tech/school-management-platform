/**
 * Client-side network failure detection.
 *
 * Used where the browser talks to Supabase directly (the owner sign-in and
 * authenticator steps) so an offline device is never told that its password is
 * wrong. Server-backed forms already receive a 503 with a connectivity message.
 */

export const NETWORK_ERROR_MESSAGE =
  "We could not reach the sign-in service. Check your internet connection and try again.";

export function isNetworkError(error: unknown): boolean {
  if (typeof navigator !== "undefined" && navigator.onLine === false) {
    return true;
  }
  if (!error || typeof error !== "object") return false;
  const candidate = error as {
    name?: string;
    status?: number;
    message?: string;
  };
  if (candidate.name === "AuthRetryableFetchError") return true;
  if (candidate.status === 0) return true;
  return /failed to fetch|fetch failed|network|load failed/i.test(
    candidate.message ?? "",
  );
}
