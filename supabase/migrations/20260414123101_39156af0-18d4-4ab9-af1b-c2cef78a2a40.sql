
CREATE POLICY "Admins can update own sessions"
  ON public.admin_sessions
  FOR UPDATE
  TO authenticated
  USING (admin_id = auth.uid() AND has_role(auth.uid(), 'admin'::app_role))
  WITH CHECK (admin_id = auth.uid() AND has_role(auth.uid(), 'admin'::app_role));
