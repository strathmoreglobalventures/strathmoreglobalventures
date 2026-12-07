
-- 1. Admin sessions: let admins view their own sessions
CREATE POLICY "Admins can view own sessions"
  ON public.admin_sessions
  FOR SELECT
  TO authenticated
  USING (admin_id = auth.uid());

-- Admin sessions: let admins insert their own sessions
CREATE POLICY "Admins can insert own sessions"
  ON public.admin_sessions
  FOR INSERT
  TO authenticated
  WITH CHECK (admin_id = auth.uid() AND has_role(auth.uid(), 'admin'::app_role));

-- Admin sessions: super admins can delete sessions (revoke)
CREATE POLICY "Super admins can delete admin sessions"
  ON public.admin_sessions
  FOR DELETE
  TO authenticated
  USING (has_role(auth.uid(), 'super_admin'::app_role));

-- 2. Payment notifications: admins can view
CREATE POLICY "Admins can view payment notifications"
  ON public.payment_notifications
  FOR SELECT
  TO authenticated
  USING (has_role(auth.uid(), 'admin'::app_role));

-- Payment notifications: admins can mark as read
CREATE POLICY "Admins can update payment notifications"
  ON public.payment_notifications
  FOR UPDATE
  TO authenticated
  USING (has_role(auth.uid(), 'admin'::app_role))
  WITH CHECK (has_role(auth.uid(), 'admin'::app_role));

-- 3. Activity logs: admins can insert their own logs
CREATE POLICY "Admins can insert own activity logs"
  ON public.admin_activity_logs
  FOR INSERT
  TO authenticated
  WITH CHECK (admin_id = auth.uid() AND has_role(auth.uid(), 'admin'::app_role));

-- Activity logs: admins can view their own logs
CREATE POLICY "Admins can view own activity logs"
  ON public.admin_activity_logs
  FOR SELECT
  TO authenticated
  USING (admin_id = auth.uid() AND has_role(auth.uid(), 'admin'::app_role));
