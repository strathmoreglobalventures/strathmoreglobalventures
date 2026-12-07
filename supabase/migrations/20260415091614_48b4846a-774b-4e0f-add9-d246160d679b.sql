CREATE OR REPLACE FUNCTION public.protect_customer_financial_fields()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  -- Allow service-role calls (auth.uid() is NULL for service-role)
  IF auth.uid() IS NULL THEN
    RETURN NEW;
  END IF;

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
$function$;