
DROP POLICY IF EXISTS "Only super admins can assign elevated roles" ON public.user_roles;
CREATE POLICY "Only super admins can assign roles"
  ON public.user_roles
  FOR INSERT
  TO authenticated
  WITH CHECK (
    user_id <> auth.uid()
    AND has_role(auth.uid(), 'super_admin'::app_role)
  );
