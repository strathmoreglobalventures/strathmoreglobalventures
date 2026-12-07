CREATE POLICY "Customers can view own notifications"
ON public.notification_logs
FOR SELECT
TO authenticated
USING (customer_id IN (
  SELECT id FROM customers WHERE user_id = auth.uid()
));