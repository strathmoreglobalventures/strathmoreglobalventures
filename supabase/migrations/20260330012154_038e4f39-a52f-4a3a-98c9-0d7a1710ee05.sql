-- Allow customers to insert their own edit logs
CREATE POLICY "Customers can insert own edit logs"
ON public.customer_edit_logs
FOR INSERT
TO authenticated
WITH CHECK (
  customer_id IN (
    SELECT id FROM public.customers WHERE user_id = auth.uid()
  )
);