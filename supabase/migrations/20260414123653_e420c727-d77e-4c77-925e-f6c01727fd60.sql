
-- 1. Allow customers to read pricing for self-service billing
CREATE POLICY "Customers can view pricing"
  ON public.property_pricing FOR SELECT TO authenticated
  USING (true);

-- Drop admin-only SELECT since the above covers all authenticated
DROP POLICY IF EXISTS "Admins can view pricing" ON public.property_pricing;

-- 2. Fix recursion risk on user_roles SELECT policies
-- The "Admins can view all roles" policy calls has_role() which queries user_roles → recursion risk
-- Replace with a direct subquery that doesn't go through has_role()
DROP POLICY IF EXISTS "Admins can view all roles" ON public.user_roles;
CREATE POLICY "Admins can view all roles"
  ON public.user_roles
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.user_roles ur
      WHERE ur.user_id = auth.uid()
        AND ur.role IN ('admin'::public.app_role, 'super_admin'::public.app_role)
    )
  );
