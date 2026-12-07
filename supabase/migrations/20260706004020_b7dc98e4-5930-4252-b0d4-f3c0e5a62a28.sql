ALTER TABLE public.payment_requests
  ADD COLUMN IF NOT EXISTS verify_token uuid;

UPDATE public.payment_requests
  SET verify_token = gen_random_uuid()
  WHERE verify_token IS NULL;

ALTER TABLE public.payment_requests
  ALTER COLUMN verify_token SET NOT NULL,
  ALTER COLUMN verify_token SET DEFAULT gen_random_uuid();

CREATE UNIQUE INDEX IF NOT EXISTS payment_requests_verify_token_key
  ON public.payment_requests(verify_token);

CREATE OR REPLACE FUNCTION public.get_receipt_verification(_token uuid)
RETURNS TABLE(
  status text,
  amount numeric,
  transaction_fee numeric,
  total_paid numeric,
  paid_at timestamptz,
  created_at timestamptz,
  paystack_reference text,
  billing_period text,
  customer_display_name text,
  customer_address text,
  customer_phone_masked text,
  customer_email_masked text,
  customer_unique_id text,
  receipt_id text,
  payment_channel text
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  pr record;
  c  record;
  addr text;
  ref_date timestamptz;
BEGIN
  SELECT * INTO pr FROM public.payment_requests WHERE verify_token = _token;
  IF NOT FOUND THEN RETURN; END IF;

  SELECT * INTO c FROM public.customers WHERE id = pr.customer_id;

  SELECT concat_ws(', ',
      NULLIF(h.number, ''),
      NULLIF(s.name, ''),
      NULLIF(e.name, ''))
    INTO addr
  FROM public.housing_numbers h
  LEFT JOIN public.streets s ON s.id = h.street_id
  LEFT JOIN public.estates e ON e.id = s.estate_id
  WHERE h.id = c.housing_number_id;

  ref_date := COALESCE(pr.paid_at, pr.created_at);

  status := pr.status;
  amount := pr.amount;
  transaction_fee := 200;
  total_paid := COALESCE(pr.amount,0) + 200;
  paid_at := pr.paid_at;
  created_at := pr.created_at;
  paystack_reference := pr.paystack_reference;
  billing_period := to_char(ref_date, 'FMMonth YYYY');
  customer_display_name := COALESCE(NULLIF(c.business_name,''), c.full_name);
  customer_address := addr;
  customer_phone_masked := CASE
    WHEN c.mobile_number IS NULL OR length(c.mobile_number) < 7 THEN NULL
    ELSE substring(c.mobile_number, 1, 4) || '****' || right(c.mobile_number, 3)
  END;
  customer_email_masked := CASE
    WHEN c.email IS NULL OR position('@' in c.email) < 2 THEN NULL
    ELSE substring(c.email, 1, 1) || '***@' || split_part(c.email, '@', 2)
  END;
  customer_unique_id := c.unique_id;
  receipt_id := 'SGV-' || to_char(ref_date, 'YYYY') || '-' || upper(substring(pr.id::text, 1, 6));
  payment_channel := CASE
    WHEN pr.paystack_reference IS NULL THEN 'Unknown'
    WHEN pr.paystack_reference LIKE 'DVA_%' THEN 'Virtual Account'
    WHEN pr.paystack_reference LIKE 'ADV_%' THEN 'Advance Payment'
    WHEN pr.paystack_reference LIKE 'BILL_%' THEN 'Paystack Checkout'
    ELSE 'Paystack'
  END;
  RETURN NEXT;
END;
$$;

GRANT EXECUTE ON FUNCTION public.get_receipt_verification(uuid) TO anon, authenticated;

CREATE OR REPLACE FUNCTION public.lookup_receipt_by_id(_receipt_id text)
RETURNS uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT verify_token
  FROM public.payment_requests
  WHERE upper('SGV-' || to_char(COALESCE(paid_at, created_at),'YYYY') || '-' || substring(id::text,1,6)) = upper(_receipt_id)
  LIMIT 1
$$;

GRANT EXECUTE ON FUNCTION public.lookup_receipt_by_id(text) TO anon, authenticated;