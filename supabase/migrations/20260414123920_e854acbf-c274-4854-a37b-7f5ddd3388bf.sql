
-- 1. Clean up ALL INSERT policies on user_roles and create one clean policy
DROP POLICY IF EXISTS "Only super admins can assign roles" ON public.user_roles;
DROP POLICY IF EXISTS "Only super admins can insert roles restrictive" ON public.user_roles;
DROP POLICY IF EXISTS "Only super admins can assign elevated roles" ON public.user_roles;

-- Single permissive INSERT policy with all guards
CREATE POLICY "Super admins can assign roles"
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

-- 2. Restrict estates, streets, housing_numbers to authenticated
DROP POLICY IF EXISTS "Anyone can view estates" ON public.estates;
DROP POLICY IF EXISTS "Public can view estates" ON public.estates;
CREATE POLICY "Authenticated can view estates"
  ON public.estates FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS "Anyone can view streets" ON public.streets;
DROP POLICY IF EXISTS "Public can view streets" ON public.streets;
CREATE POLICY "Authenticated can view streets"
  ON public.streets FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS "Anyone can view housing numbers" ON public.housing_numbers;
DROP POLICY IF EXISTS "Public can view housing_numbers" ON public.housing_numbers;
CREATE POLICY "Authenticated can view housing numbers"
  ON public.housing_numbers FOR SELECT TO authenticated USING (true);
