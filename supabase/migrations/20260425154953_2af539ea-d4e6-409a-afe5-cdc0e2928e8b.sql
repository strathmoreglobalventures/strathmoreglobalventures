
-- 1. Immutable log of payments made to deleted customers' DVAs
CREATE TABLE IF NOT EXISTS public.deleted_customer_payments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  original_customer_id uuid NOT NULL,
  customer_unique_id integer,
  customer_full_name text NOT NULL,
  customer_business_name text,
  customer_email text,
  customer_mobile text,
  estate_name text,
  street_name text,
  housing_number text,
  dva_account_number text,
  dva_account_name text,
  dva_bank_name text,
  paystack_customer_code text,
  payment_request_id uuid,
  paystack_reference text,
  amount numeric NOT NULL DEFAULT 0,
  transaction_fee numeric NOT NULL DEFAULT 0,
  payment_channel text,
  paid_at timestamptz,
  source text NOT NULL DEFAULT 'customer_deletion',
  archived_at timestamptz NOT NULL DEFAULT now(),
  deleted_by uuid
);

CREATE INDEX IF NOT EXISTS deleted_customer_payments_orig_idx
  ON public.deleted_customer_payments (original_customer_id);
CREATE INDEX IF NOT EXISTS deleted_customer_payments_dva_idx
  ON public.deleted_customer_payments (dva_account_number);
CREATE INDEX IF NOT EXISTS deleted_customer_payments_archived_idx
  ON public.deleted_customer_payments (archived_at DESC);

ALTER TABLE public.deleted_customer_payments ENABLE ROW LEVEL SECURITY;

-- Only admins/super_admins can read; no one can update or delete (immutable)
DROP POLICY IF EXISTS "Admins view deleted customer payments" ON public.deleted_customer_payments;
CREATE POLICY "Admins view deleted customer payments"
  ON public.deleted_customer_payments
  FOR SELECT
  TO authenticated
  USING (public.is_admin_or_super_admin(auth.uid()));

-- Block any UPDATE / DELETE entirely (no policies = denied under RLS)
-- Insert is performed by trigger running as SECURITY DEFINER, no user policy needed.

-- 2. Trigger to archive customer's payments + DVA history before deletion
CREATE OR REPLACE FUNCTION public.archive_deleted_customer_payments()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_estate_name text;
  v_street_name text;
  v_housing_number text;
  v_actor uuid;
BEGIN
  v_actor := auth.uid();

  -- Look up estate / street / housing for context
  SELECT e.name, s.name, h.number
    INTO v_estate_name, v_street_name, v_housing_number
  FROM public.housing_numbers h
  LEFT JOIN public.streets s ON s.id = h.street_id
  LEFT JOIN public.estates e ON e.id = s.estate_id
  WHERE h.id = OLD.housing_number_id;

  -- Archive every paid payment_request belonging to this customer
  INSERT INTO public.deleted_customer_payments (
    original_customer_id, customer_unique_id, customer_full_name,
    customer_business_name, customer_email, customer_mobile,
    estate_name, street_name, housing_number,
    dva_account_number, dva_account_name, dva_bank_name,
    paystack_customer_code, payment_request_id, paystack_reference,
    amount, transaction_fee, payment_channel, paid_at,
    source, deleted_by
  )
  SELECT
    OLD.id, OLD.unique_id, OLD.full_name,
    OLD.business_name, OLD.email, OLD.mobile_number,
    v_estate_name, v_street_name, v_housing_number,
    OLD.paystack_dva_account_number, OLD.paystack_dva_account_name, OLD.paystack_dva_bank_name,
    OLD.paystack_customer_code, pr.id, pr.paystack_reference,
    pr.amount, 200, 'paystack', pr.paid_at,
    'paid_payment_request', v_actor
  FROM public.payment_requests pr
  WHERE pr.customer_id = OLD.id
    AND pr.status = 'paid';

  -- Also archive every previously-deactivated DVA (so DVA list is preserved even with no payments)
  INSERT INTO public.deleted_customer_payments (
    original_customer_id, customer_unique_id, customer_full_name,
    customer_business_name, customer_email, customer_mobile,
    estate_name, street_name, housing_number,
    dva_account_number, dva_account_name, dva_bank_name,
    paystack_customer_code,
    amount, transaction_fee, payment_channel, paid_at,
    source, deleted_by
  )
  SELECT
    OLD.id, OLD.unique_id, OLD.full_name,
    OLD.business_name, OLD.email, OLD.mobile_number,
    v_estate_name, v_street_name, v_housing_number,
    h.account_number, h.account_name, h.bank_name,
    h.paystack_customer_code,
    0, 0, 'dva_history_record', h.deactivated_at,
    'historical_dva', v_actor
  FROM public.customer_dva_history h
  WHERE h.customer_id = OLD.id;

  RETURN OLD;
END;
$$;

DROP TRIGGER IF EXISTS trg_archive_deleted_customer_payments ON public.customers;
CREATE TRIGGER trg_archive_deleted_customer_payments
  BEFORE DELETE ON public.customers
  FOR EACH ROW
  EXECUTE FUNCTION public.archive_deleted_customer_payments();
