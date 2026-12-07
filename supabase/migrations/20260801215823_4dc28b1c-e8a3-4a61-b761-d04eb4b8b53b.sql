ALTER TABLE public.payment_requests
  ADD COLUMN IF NOT EXISTS allocation_months jsonb,
  ADD COLUMN IF NOT EXISTS remaining_months jsonb;

-- Oldest-first credit application
CREATE OR REPLACE FUNCTION public.apply_credit_balance_to_outstanding(_customer_id uuid)
 RETURNS TABLE(applied_total numeric, bills_cleared integer)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_credit numeric;
  v_start_credit numeric;
  v_bill record;
  v_apply numeric;
  v_bill_balance numeric;
  v_new_paid numeric;
  v_new_status text;
  v_applied_total numeric := 0;
  v_bills_cleared integer := 0;
BEGIN
  SELECT COALESCE(credit_balance, 0) INTO v_credit
  FROM public.customers WHERE id = _customer_id FOR UPDATE;

  IF v_credit IS NULL OR v_credit <= 0 THEN
    applied_total := 0; bills_cleared := 0; RETURN NEXT; RETURN;
  END IF;

  v_start_credit := v_credit;

  FOR v_bill IN
    SELECT id, amount, paid_amount, billing_month
    FROM public.customer_bills
    WHERE customer_id = _customer_id
      AND status <> 'paid'
    ORDER BY billing_month ASC
  LOOP
    EXIT WHEN v_credit <= 0;
    v_bill_balance := COALESCE(v_bill.amount,0) - COALESCE(v_bill.paid_amount,0);
    IF v_bill_balance <= 0 THEN CONTINUE; END IF;

    v_apply := LEAST(v_credit, v_bill_balance);
    v_new_paid := COALESCE(v_bill.paid_amount,0) + v_apply;
    v_new_status := CASE WHEN v_new_paid >= COALESCE(v_bill.amount,0) THEN 'paid' ELSE 'partial' END;

    UPDATE public.customer_bills
       SET paid_amount = v_new_paid,
           status = v_new_status,
           updated_at = now()
     WHERE id = v_bill.id;

    IF v_new_status = 'paid' THEN v_bills_cleared := v_bills_cleared + 1; END IF;
    v_applied_total := v_applied_total + v_apply;
    v_credit := v_credit - v_apply;
  END LOOP;

  IF v_applied_total > 0 THEN
    UPDATE public.customers
       SET credit_balance = v_credit, updated_at = now()
     WHERE id = _customer_id;

    INSERT INTO public.advance_payment_transactions
      (customer_id, transaction_type, amount, balance_before, balance_after, notes)
    VALUES
      (_customer_id, 'deduction', v_applied_total, v_start_credit, v_credit,
       'Credit balance auto-applied to oldest outstanding bills');
  END IF;

  applied_total := v_applied_total;
  bills_cleared := v_bills_cleared;
  RETURN NEXT;
END;
$function$;

-- Receipt verification: months covered/remaining + LGA suffix on address
DROP FUNCTION IF EXISTS public.get_receipt_verification(uuid);
CREATE FUNCTION public.get_receipt_verification(_token uuid)
 RETURNS TABLE(status text, amount numeric, transaction_fee numeric, total_paid numeric, paid_at timestamp with time zone, created_at timestamp with time zone, paystack_reference text, billing_period text, customer_display_name text, customer_address text, customer_phone_masked text, customer_email_masked text, customer_unique_id text, receipt_id text, payment_channel text, allocation_months jsonb, remaining_months jsonb)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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

  IF addr IS NOT NULL AND addr <> '' THEN
    addr := addr || ', Ifako-Ijaye L. G. A., Lagos, Nigeria.';
  END IF;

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
  customer_unique_id := c.unique_id::text;
  receipt_id := 'SGV-' || to_char(ref_date, 'YYYY') || '-' || upper(substring(pr.id::text, 1, 6));
  payment_channel := CASE
    WHEN pr.paystack_reference IS NULL THEN 'Unknown'
    WHEN pr.paystack_reference LIKE 'DVA_%' THEN 'Virtual Account'
    WHEN pr.paystack_reference LIKE 'ADV_%' THEN 'Advance Payment'
    WHEN pr.paystack_reference LIKE 'BILL_%' THEN 'Paystack Checkout'
    ELSE 'Paystack'
  END;
  allocation_months := pr.allocation_months;
  remaining_months := pr.remaining_months;
  RETURN NEXT;
END;
$function$;