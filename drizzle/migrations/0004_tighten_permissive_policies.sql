DROP POLICY IF EXISTS "Customers can view pricing" ON public.property_pricing;
CREATE POLICY "Admins can view pricing" ON public.property_pricing
  FOR SELECT TO authenticated USING (public.is_admin_or_super_admin(auth.uid()));

DROP POLICY IF EXISTS "Authenticated can view estates" ON public.estates;
CREATE POLICY "Admins or residents can view estates" ON public.estates
  FOR SELECT TO authenticated USING (
    public.is_admin_or_super_admin(auth.uid()) OR EXISTS (
      SELECT 1 FROM public.customers c
      JOIN public.housing_numbers h ON h.id = c.housing_number_id
      JOIN public.streets s ON s.id = h.street_id
      WHERE c.user_id = auth.uid() AND s.estate_id = estates.id));

DROP POLICY IF EXISTS "Authenticated can view streets" ON public.streets;
CREATE POLICY "Admins or residents can view streets" ON public.streets
  FOR SELECT TO authenticated USING (
    public.is_admin_or_super_admin(auth.uid()) OR EXISTS (
      SELECT 1 FROM public.customers c
      JOIN public.housing_numbers h ON h.id = c.housing_number_id
      WHERE c.user_id = auth.uid() AND h.street_id = streets.id));

DROP POLICY IF EXISTS "Authenticated can view housing numbers" ON public.housing_numbers;
CREATE POLICY "Admins or residents can view housing numbers" ON public.housing_numbers
  FOR SELECT TO authenticated USING (
    public.is_admin_or_super_admin(auth.uid()) OR EXISTS (
      SELECT 1 FROM public.customers c
      WHERE c.user_id = auth.uid() AND c.housing_number_id = housing_numbers.id));

DROP POLICY IF EXISTS "Service role can insert login logs" ON public.customer_login_logs;
CREATE POLICY "Customers can log their own login" ON public.customer_login_logs
  FOR INSERT TO authenticated WITH CHECK (
    user_id = auth.uid() AND (customer_id IS NULL OR EXISTS (
      SELECT 1 FROM public.customers c WHERE c.id = customer_id AND c.user_id = auth.uid())));