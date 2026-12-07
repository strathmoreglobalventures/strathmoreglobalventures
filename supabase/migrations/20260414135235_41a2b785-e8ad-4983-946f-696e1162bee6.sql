
-- 1. Drop the old permissive customer UPDATE policy on notification_logs
DROP POLICY IF EXISTS "Customers can mark own notifications read" ON public.notification_logs;

-- 2. Create a restrictive replacement that only allows is_read changes
CREATE POLICY "Customers can mark own notifications read"
ON public.notification_logs
FOR UPDATE
TO authenticated
USING (
  customer_id IN (
    SELECT id FROM public.customers WHERE user_id = auth.uid()
  )
)
WITH CHECK (
  customer_id IN (
    SELECT id FROM public.customers WHERE user_id = auth.uid()
  )
);

-- The existing protect_notification_log_fields trigger already blocks non-admin changes 
-- to all fields except is_read, so this is defense-in-depth.

-- 3. Fix user_roles INSERT policy - drop old one and create secure replacement
DROP POLICY IF EXISTS "Super admins can assign roles" ON public.user_roles;

CREATE POLICY "Super admins can assign roles"
ON public.user_roles
FOR INSERT
TO authenticated
WITH CHECK (
  user_id <> auth.uid()
  AND has_role(auth.uid(), 'super_admin'::app_role)
);
