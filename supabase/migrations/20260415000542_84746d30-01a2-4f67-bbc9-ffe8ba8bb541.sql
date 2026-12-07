-- Attach the existing protect_customer_financial_fields function as a trigger on the customers table
-- This prevents non-admin customers from modifying financial fields like advance_balance, credit_balance, etc.
CREATE TRIGGER protect_customer_financial_fields_trigger
BEFORE UPDATE ON public.customers
FOR EACH ROW
EXECUTE FUNCTION public.protect_customer_financial_fields();

-- Also attach the protect_notification_log_fields trigger if missing
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.triggers 
    WHERE trigger_name = 'protect_notification_log_fields_trigger' 
    AND event_object_table = 'notification_logs'
  ) THEN
    CREATE TRIGGER protect_notification_log_fields_trigger
    BEFORE UPDATE ON public.notification_logs
    FOR EACH ROW
    EXECUTE FUNCTION public.protect_notification_log_fields();
  END IF;
END $$;