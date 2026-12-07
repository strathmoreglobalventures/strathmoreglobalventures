
-- Allow super admins to UPDATE admin_sessions (needed for logout_at)
CREATE POLICY "Super admins can update admin sessions"
ON public.admin_sessions
FOR UPDATE
TO authenticated
USING (has_role(auth.uid(), 'super_admin'::app_role))
WITH CHECK (has_role(auth.uid(), 'super_admin'::app_role));
