
DROP POLICY IF EXISTS "Only super admins can assign roles" ON public.user_roles;
CREATE POLICY "Only super admins can assign roles"
  ON public.user_roles
  FOR INSERT
  TO authenticated
  WITH CHECK (
    user_id <> auth.uid()
    AND EXISTS (
      SELECT 1 FROM public.user_roles ur
      WHERE ur.user_id = auth.uid()
        AND ur.role = 'super_admin'::public.app_role
    )
  );
