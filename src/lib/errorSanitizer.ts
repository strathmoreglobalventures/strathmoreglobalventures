/**
 * Error Sanitizer Utility
 * Sanitizes technical exceptions, database errors, API responses, and email provider
 * messages into clean, professional business copy.
 * Ensures no raw JSON, URLs, HTTP status codes, or stack traces reach the user interface.
 */

export function sanitizeUserFacingError(
  error: unknown,
  fallback = "An unexpected issue occurred while processing your request. Please try again or contact support."
): string {
  if (!error) return fallback;

  let raw = "";
  if (typeof error === "string") {
    raw = error;
  } else if (error instanceof Error) {
    raw = error.message;
  } else if (typeof error === "object") {
    const errObj = error as Record<string, any>;
    raw = errObj.message || errObj.error_description || errObj.error || JSON.stringify(error);
  }

  const lower = raw.toLowerCase();

  // 1. Resend domain / authentication verification
  if (
    lower.includes("not verified") ||
    lower.includes("domain") ||
    lower.includes("api key") ||
    lower.includes("resend") ||
    lower.includes("from address") ||
    lower.includes("sender")
  ) {
    return "Email delivery requires verified sender settings. Please ensure your domain configuration is active.";
  }

  // 2. Daily limits and rate limits
  if (
    lower.includes("daily") ||
    lower.includes("quota") ||
    lower.includes("rate_limit") ||
    lower.includes("rate limit") ||
    lower.includes("too many requests") ||
    lower.includes("429") ||
    lower.includes("limit exceeded")
  ) {
    return "Daily email quota reached (100 emails/day). Unsent emails remain queued and will continue on the next scheduled run.";
  }

  // 3. Network or connection errors
  if (
    lower.includes("failed to fetch") ||
    lower.includes("networkerror") ||
    lower.includes("network error") ||
    lower.includes("timeout") ||
    lower.includes("aborted") ||
    lower.includes("connection refused") ||
    lower.includes("load failed")
  ) {
    return "Unable to connect to the server. Please check your internet connection and try again.";
  }

  // 4. Session and authentication
  if (
    lower.includes("jwt") ||
    lower.includes("token expired") ||
    lower.includes("unauthorized") ||
    lower.includes("not authenticated") ||
    lower.includes("pgrst301") ||
    lower.includes("invalid password")
  ) {
    return "Your session has expired or authorization failed. Please sign in again to continue.";
  }

  // 5. Database errors
  if (
    lower.includes("pgrst") ||
    lower.includes("relation") ||
    lower.includes("column") ||
    lower.includes("duplicate key") ||
    lower.includes("violates") ||
    lower.includes("syntax error") ||
    lower.includes("null value in column")
  ) {
    return "Unable to complete database operation. Please refresh the page and try again.";
  }

  // 6. Clean raw strings: strip URLs, JSON brackets, stack traces
  let clean = raw
    .replace(/https?:\/\/[^\s]+/gi, "")
    .replace(/\{[\s\S]*?\}/g, "")
    .replace(/at\s+[\w.<>]+(?::\d+:\d+)?/gi, "")
    .replace(/\[object Object\]/gi, "")
    .trim();

  if (!clean || clean.length < 5 || /^[A-Z0-9_-]+$/.test(clean)) {
    return fallback;
  }

  return clean;
}

/**
 * Sanitizes reasons for customer skipped or failed status in tables and logs
 */
export function sanitizeCustomerReason(reason?: string | null): string {
  if (!reason) return "Skipped";
  const lower = reason.toLowerCase();

  if (lower.includes("no email") || lower.includes("missing email")) {
    return "No email address registered";
  }
  if (lower.includes("no unpaid") || lower.includes("fully paid") || lower.includes("already paid")) {
    return "No outstanding balance for this month";
  }
  if (lower.includes("already sent") || lower.includes("previously sent")) {
    return "Bill statement already sent for this month";
  }
  if (lower.includes("quota") || lower.includes("daily limit")) {
    return "Queued for next daily quota window";
  }
  if (lower.includes("domain") || lower.includes("verify") || lower.includes("resend")) {
    return "Email service configuration check required";
  }
  return sanitizeUserFacingError(reason, "Delivery skipped");
}
￼Enter
