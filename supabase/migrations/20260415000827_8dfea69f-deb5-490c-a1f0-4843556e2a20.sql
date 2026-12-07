-- Remove the customer INSERT policy on customer_edit_logs to prevent audit trail manipulation
DROP POLICY IF EXISTS "Customers can insert own edit logs" ON public.customer_edit_logs;