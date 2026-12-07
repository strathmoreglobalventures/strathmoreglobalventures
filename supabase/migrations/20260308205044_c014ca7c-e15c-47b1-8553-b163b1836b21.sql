
ALTER TABLE public.notification_logs ADD COLUMN is_read boolean NOT NULL DEFAULT false;

-- Allow customers to update their own notifications (mark as read)
CREATE POLICY "Customers can update own notifications"
ON public.notification_logs
FOR UPDATE
TO authenticated
USING (customer_id IN (SELECT id FROM customers WHERE user_id = auth.uid()))
WITH CHECK (customer_id IN (SELECT id FROM customers WHERE user_id = auth.uid()));
