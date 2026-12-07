
-- 1. property_pricing: drop and recreate with authenticated
DROP POLICY IF EXISTS "Admins can view pricing" ON public.property_pricing;
DROP POLICY IF EXISTS "Admins can insert pricing" ON public.property_pricing;
DROP POLICY IF EXISTS "Admins can update pricing" ON public.property_pricing;
DROP POLICY IF EXISTS "Admins can delete pricing" ON public.property_pricing;
DROP POLICY IF EXISTS "Only admins can manage pricing" ON public.property_pricing;
DROP POLICY IF EXISTS "Admins can manage property_pricing" ON public.property_pricing;

CREATE POLICY "Admins can view pricing"
  ON public.property_pricing FOR SELECT TO authenticated
  USING (public.has_role(auth.uid(), 'admin'::public.app_role));

CREATE POLICY "Admins can insert pricing"
  ON public.property_pricing FOR INSERT TO authenticated
  WITH CHECK (public.has_role(auth.uid(), 'admin'::public.app_role));

CREATE POLICY "Admins can update pricing"
  ON public.property_pricing FOR UPDATE TO authenticated
  USING (public.has_role(auth.uid(), 'admin'::public.app_role))
  WITH CHECK (public.has_role(auth.uid(), 'admin'::public.app_role));

CREATE POLICY "Admins can delete pricing"
  ON public.property_pricing FOR DELETE TO authenticated
  USING (public.has_role(auth.uid(), 'admin'::public.app_role));

-- 2. customer_bills: drop and recreate
DROP POLICY IF EXISTS "Admins can manage customer_bills" ON public.customer_bills;
DROP POLICY IF EXISTS "Customers can view own bills" ON public.customer_bills;

CREATE POLICY "Admins can manage customer_bills"
  ON public.customer_bills FOR ALL TO authenticated
  USING (public.has_role(auth.uid(), 'admin'::public.app_role))
  WITH CHECK (public.has_role(auth.uid(), 'admin'::public.app_role));

CREATE POLICY "Customers can view own bills"
  ON public.customer_bills FOR SELECT TO authenticated
  USING (customer_id IN (SELECT id FROM public.customers WHERE user_id = auth.uid()));

-- 3. notification_logs: drop and recreate
DROP POLICY IF EXISTS "Admins can manage notification_logs" ON public.notification_logs;
DROP POLICY IF EXISTS "Customers can view own notifications" ON public.notification_logs;

CREATE POLICY "Admins can manage notification_logs"
  ON public.notification_logs FOR ALL TO authenticated
  USING (public.has_role(auth.uid(), 'admin'::public.app_role))
  WITH CHECK (public.has_role(auth.uid(), 'admin'::public.app_role));

CREATE POLICY "Customers can view own notifications"
  ON public.notification_logs FOR SELECT TO authenticated
  USING (customer_id IN (SELECT id FROM public.customers WHERE user_id = auth.uid()));

-- 4. bill_generation_runs: drop and recreate
DROP POLICY IF EXISTS "Admins can manage bill_generation_runs" ON public.bill_generation_runs;
DROP POLICY IF EXISTS "Only admins can manage bill generation runs" ON public.bill_generation_runs;

CREATE POLICY "Admins can manage bill_generation_runs"
  ON public.bill_generation_runs FOR ALL TO authenticated
  USING (public.has_role(auth.uid(), 'admin'::public.app_role))
  WITH CHECK (public.has_role(auth.uid(), 'admin'::public.app_role));

-- 5. payment_requests: drop and recreate
DROP POLICY IF EXISTS "Admins can manage payment_requests" ON public.payment_requests;
DROP POLICY IF EXISTS "Customers can view own payment requests" ON public.payment_requests;
DROP POLICY IF EXISTS "Only admins can manage payment requests" ON public.payment_requests;

CREATE POLICY "Admins can manage payment_requests"
  ON public.payment_requests FOR ALL TO authenticated
  USING (public.has_role(auth.uid(), 'admin'::public.app_role))
  WITH CHECK (public.has_role(auth.uid(), 'admin'::public.app_role));

CREATE POLICY "Customers can view own payment requests"
  ON public.payment_requests FOR SELECT TO authenticated
  USING (customer_id IN (SELECT id FROM public.customers WHERE user_id = auth.uid()));

-- 6. dev_access_logs: add INSERT policy for service/admin use
DROP POLICY IF EXISTS "Admins can view dev access logs" ON public.dev_access_logs;
DROP POLICY IF EXISTS "Super admins can view dev access logs" ON public.dev_access_logs;

CREATE POLICY "Admins can view dev access logs"
  ON public.dev_access_logs FOR SELECT TO authenticated
  USING (public.has_role(auth.uid(), 'admin'::public.app_role));

CREATE POLICY "Admins can insert dev access logs"
  ON public.dev_access_logs FOR INSERT TO authenticated
  WITH CHECK (public.has_role(auth.uid(), 'admin'::public.app_role));
