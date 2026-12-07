CREATE OR REPLACE FUNCTION public.apply_credit_balance_to_outstanding(_customer_id uuid)
RETURNS TABLE(applied_total numeric, bills_cleared integer)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_credit numeric;
  v_start_credit numeric;
  v_bill record;
  v_apply numeric;
  v_bill_balance numeric;
  v_new_paid numeric;
  v_new_status text;
  v_current_month_str date;
  v_applied_total numeric := 0;
  v_bills_cleared integer := 0;
BEGIN
  SELECT COALESCE(credit_balance, 0) INTO v_credit
  FROM public.customers WHERE id = _customer_id FOR UPDATE;

  IF v_credit IS NULL OR v_credit <= 0 THEN
    applied_total := 0; bills_cleared := 0; RETURN NEXT; RETURN;
  END IF;

  v_start_credit := v_credit;
  v_current_month_str := date_trunc('month', now())::date;

  FOR v_bill IN
    SELECT id, amount, paid_amount, billing_month
    FROM public.customer_bills
    WHERE customer_id = _customer_id
      AND status <> 'paid'
    ORDER BY
      CASE WHEN billing_month = v_current_month_str THEN 0 ELSE 1 END,
      billing_month DESC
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
       'Credit balance auto-applied to outstanding bills');
  END IF;

  applied_total := v_applied_total;
  bills_cleared := v_bills_cleared;
  RETURN NEXT;
END;
$$;

CREATE OR REPLACE FUNCTION public.trg_auto_apply_credit_balance()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_outstanding numeric;
BEGIN
  IF NEW.credit_balance IS NULL OR NEW.credit_balance <= 0 THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'UPDATE' AND OLD.credit_balance = NEW.credit_balance THEN
    RETURN NEW;
  END IF;

  SELECT COALESCE(SUM(amount - paid_amount), 0)
    INTO v_outstanding
  FROM public.customer_bills
  WHERE customer_id = NEW.id AND status <> 'paid';

  IF v_outstanding <= 0 THEN
    RETURN NEW;
  END IF;

  PERFORM public.apply_credit_balance_to_outstanding(NEW.id);
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS auto_apply_credit_balance_trigger ON public.customers;
CREATE TRIGGER auto_apply_credit_balance_trigger
AFTER INSERT OR UPDATE OF credit_balance ON public.customers
FOR EACH ROW
EXECUTE FUNCTION public.trg_auto_apply_credit_balance();

CREATE OR REPLACE FUNCTION public.sweep_all_credit_balances_to_arrears()
RETURNS TABLE(customers_processed integer, total_applied numeric, bills_cleared integer)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_customer record;
  v_applied numeric;
  v_cleared integer;
  v_customers_processed integer := 0;
  v_total_applied numeric := 0;
  v_bills_cleared integer := 0;
BEGIN
  FOR v_customer IN
    SELECT c.id
    FROM public.customers c
    WHERE COALESCE(c.credit_balance, 0) > 0
      AND EXISTS (
        SELECT 1 FROM public.customer_bills b
        WHERE b.customer_id = c.id AND b.status <> 'paid'
      )
  LOOP
    SELECT r.applied_total, r.bills_cleared
      INTO v_applied, v_cleared
    FROM public.apply_credit_balance_to_outstanding(v_customer.id) AS r;

    IF v_applied > 0 THEN
      v_customers_processed := v_customers_processed + 1;
      v_total_applied := v_total_applied + v_applied;
      v_bills_cleared := v_bills_cleared + v_cleared;
    END IF;
  END LOOP;

  customers_processed := v_customers_processed;
  total_applied := v_total_applied;
  bills_cleared := v_bills_cleared;
  RETURN NEXT;
END;
$$;

SELECT * FROM public.sweep_all_credit_balances_to_arrears();