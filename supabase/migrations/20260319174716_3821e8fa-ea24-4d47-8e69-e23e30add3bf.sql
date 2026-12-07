-- 1. CRITICAL: Remove unrestricted account linking policy
DROP POLICY IF EXISTS "Authenticated users can link customer accounts" ON public.customers;
-- Account linking is handled by edge functions using service role, no client-side policy needed

-- 2. CRITICAL: Restrict customer update to safe columns only via column-level grant
-- First revoke broad UPDATE, then grant only safe columns
REVOKE UPDATE ON public.customers FROM authenticated;
GRANT UPDATE (full_name, email, mobile_number, whatsapp_number, title, business_name, contact_person_first_name, contact_person_last_name, contact_person_email, contact_person_mobile, contact_person_whatsapp, contact_person_position) ON public.customers TO authenticated;

-- 3. WARN: Restrict notification_logs update to is_read only
DROP POLICY IF EXISTS "Customers can update own notifications" ON public.notification_logs;

REVOKE UPDATE ON public.notification_logs FROM authenticated;
GRANT UPDATE (is_read) ON public.notification_logs TO authenticated;

CREATE POLICY "Customers can mark own notifications read"
ON public.notification_logs
FOR UPDATE
TO authenticated
USING (customer_id IN (SELECT id FROM public.customers WHERE user_id = auth.uid()));

-- 4. WARN: Remove customer insert on audit logs - should be service role only
DROP POLICY IF EXISTS "Customers can insert own edit logs" ON public.customer_edit_logs;