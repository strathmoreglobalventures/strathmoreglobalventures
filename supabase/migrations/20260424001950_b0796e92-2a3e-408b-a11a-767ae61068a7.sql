-- Defense-in-depth: prevent duplicate payment_requests at the database level
-- by ensuring no two PAID rows can share the same raw Paystack reference,
-- even when wrapped in synthetic prefixes like DVA_<ts>_<ref> or DVA_FEE_<ts>_<ref>.
-- This makes 6× duplicate credits PHYSICALLY IMPOSSIBLE even under webhook retry races.

-- Helper: extract the raw Paystack reference from any stored value.
CREATE OR REPLACE FUNCTION public.extract_raw_paystack_ref(ref text)
RETURNS text
LANGUAGE sql
IMMUTABLE
SET search_path = public
AS $$
  SELECT CASE
    WHEN ref IS NULL THEN NULL
    WHEN ref LIKE 'DVA_FEE_%' THEN regexp_replace(ref, '^DVA_FEE_[0-9]+_', '')
    WHEN ref LIKE 'DVA_%'     THEN regexp_replace(ref, '^DVA_[0-9]+_', '')
    ELSE ref
  END
$$;

-- Partial unique index: only enforce uniqueness for PAID rows with a reference.
-- Pending rows (e.g. multiple admin-initiated requests) are unaffected.
CREATE UNIQUE INDEX IF NOT EXISTS payment_requests_raw_ref_paid_uniq
  ON public.payment_requests (public.extract_raw_paystack_ref(paystack_reference))
  WHERE status = 'paid' AND paystack_reference IS NOT NULL;

-- Same protection on payment_notifications: one notification per raw reference.
CREATE UNIQUE INDEX IF NOT EXISTS payment_notifications_payment_ref_uniq
  ON public.payment_notifications (payment_ref)
  WHERE payment_ref IS NOT NULL;