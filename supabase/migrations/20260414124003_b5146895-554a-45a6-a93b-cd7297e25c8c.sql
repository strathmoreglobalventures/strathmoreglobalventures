
-- Drop public SELECT policies
DROP POLICY IF EXISTS "Everyone can view estates" ON public.estates;
DROP POLICY IF EXISTS "Everyone can view housing_numbers" ON public.housing_numbers;
DROP POLICY IF EXISTS "Everyone can view streets" ON public.streets;

-- Fix admin ALL policies from public to authenticated
DROP POLICY IF EXISTS "Admins can manage estates" ON public.estates;
CREATE POLICY "Admins can manage estates"
  ON public.estates FOR ALL TO authenticated
  USING (public.has_role(auth.uid(), 'admin'::public.app_role))
  WITH CHECK (public.has_role(auth.uid(), 'admin'::public.app_role));

DROP POLICY IF EXISTS "Admins can manage housing_numbers" ON public.housing_numbers;
CREATE POLICY "Admins can manage housing_numbers"
  ON public.housing_numbers FOR ALL TO authenticated
  USING (public.has_role(auth.uid(), 'admin'::public.app_role))
  WITH CHECK (public.has_role(auth.uid(), 'admin'::public.app_role));

DROP POLICY IF EXISTS "Admins can manage streets" ON public.streets;
CREATE POLICY "Admins can manage streets"
  ON public.streets FOR ALL TO authenticated
  USING (public.has_role(auth.uid(), 'admin'::public.app_role))
  WITH CHECK (public.has_role(auth.uid(), 'admin'::public.app_role));
