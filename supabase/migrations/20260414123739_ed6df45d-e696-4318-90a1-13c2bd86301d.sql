
-- 1. Fix privilege escalation on user_roles INSERT
-- Add a RESTRICTIVE policy that blocks all non-super-admin INSERT attempts
CREATE POLICY "Only super admins can insert roles restrictive"
  ON public.user_roles
  AS RESTRICTIVE
  FOR INSERT
  TO authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.user_roles ur
      WHERE ur.user_id = auth.uid()
        AND ur.role = 'super_admin'::public.app_role
    )
  );

-- 2. Fix customers UPDATE: remove customer self-update and replace with column-restricted approach
-- We use a trigger to prevent customers from changing financial fields
DROP POLICY IF EXISTS "Customers can update their own data" ON public.customers;

-- Allow customers to update only non-financial fields
CREATE POLICY "Customers can update own non-financial data"
  ON public.customers
  FOR UPDATE
  TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

-- Create a trigger to block financial field changes by non-admins
CREATE OR REPLACE FUNCTION public.protect_customer_financial_fields()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  -- If user is admin/super_admin, allow all changes
  IF EXISTS (
    SELECT 1 FROM public.user_roles
    WHERE user_id = auth.uid()
      AND role IN ('admin'::app_role, 'super_admin'::app_role)
  ) THEN
    RETURN NEW;
  END IF;

  -- For non-admin users, prevent changes to financial fields
  IF NEW.advance_balance IS DISTINCT FROM OLD.advance_balance
    OR NEW.credit_balance IS DISTINCT FROM OLD.credit_balance
    OR NEW.advance_months_covered IS DISTINCT FROM OLD.advance_months_covered
    OR NEW.pre_onboarding_paid_months IS DISTINCT FROM OLD.pre_onboarding_paid_months
    OR NEW.paystack_customer_code IS DISTINCT FROM OLD.paystack_customer_code
    OR NEW.paystack_dva_account_name IS DISTINCT FROM OLD.paystack_dva_account_name
    OR NEW.paystack_dva_account_number IS DISTINCT FROM OLD.paystack_dva_account_number
    OR NEW.paystack_dva_bank_name IS DISTINCT FROM OLD.paystack_dva_bank_name
    OR NEW.unique_id IS DISTINCT FROM OLD.unique_id
  THEN
    RAISE EXCEPTION 'Permission denied: cannot modify financial or system fields';
  END IF;

  RETURN NEW;
END;
$$;

CREATE TRIGGER protect_customer_financials
  BEFORE UPDATE ON public.customers
  FOR EACH ROW
  EXECUTE FUNCTION public.protect_customer_financial_fields();

-- 3. Fix admin sessions SELECT to require admin role
DROP POLICY IF EXISTS "Admins can view own sessions" ON public.admin_sessions;
CREATE POLICY "Admins can view own sessions"
  ON public.admin_sessions
  FOR SELECT
  TO authenticated
  USING (admin_id = auth.uid() AND public.has_role(auth.uid(), 'admin'::public.app_role));
