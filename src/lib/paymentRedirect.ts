/**
 * Unified post-payment redirect helper.
 * All Paystack onSuccess callbacks should call this so behaviour is identical:
 *   - Same query params (`payment=success&ref=…`)
 *   - Same destination (/customer-dashboard)
 *
 * The dashboard reads `ref` and asks the verify-payment edge function for the
 * authoritative status (Paystack + our DB) — no per-second polling needed.
 */
export function redirectToDashboardSuccess(reference?: string) {
  const params = new URLSearchParams({ payment: "success" });
  if (reference) params.set("ref", reference);
  // Hard navigation is intentional: it remounts the dashboard and triggers the
  // verify effect with a clean state. SPA navigation is fine too — both work
  // because the verify effect keys on the `ref` query param.
  window.location.href = `/customer-dashboard?${params.toString()}`;
}

export function redirectToDashboardFailed(reason?: string) {
  const params = new URLSearchParams({ payment: "failed" });
  if (reason) params.set("reason", reason);
  window.location.href = `/customer-dashboard?${params.toString()}`;
}
