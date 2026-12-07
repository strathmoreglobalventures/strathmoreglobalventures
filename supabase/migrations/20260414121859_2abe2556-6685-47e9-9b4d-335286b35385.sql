
-- 1. Fix customers "view own data" policy: change from public to authenticated
DROP POLICY IF EXISTS "Customers can view their own data" ON public.customers;
CREATE POLICY "Customers can view their own data"
  ON public.customers
  FOR SELECT
  TO authenticated
  USING (user_id = auth.uid());

-- 2. Fix user_roles INSERT policy: only super_admins can assign elevated roles
DROP POLICY IF EXISTS "Only admins can assign roles" ON public.user_roles;
CREATE POLICY "Only super admins can assign elevated roles"
  ON public.user_roles
  FOR INSERT
  TO authenticated
  WITH CHECK (
    -- Cannot assign roles to yourself
    user_id <> auth.uid()
    AND (
      -- Super admins can assign any role
      has_role(auth.uid(), 'super_admin'::app_role)
      OR (
        -- Regular admins can only assign 'customer' role
        has_role(auth.uid(), 'admin'::app_role)
        AND role = 'customer'::app_role
      )
    )
  );

-- 3. Add DELETE policy: only super_admins can remove roles
CREATE POLICY "Only super admins can delete roles"
  ON public.user_roles
  FOR DELETE
  TO authenticated
  USING (has_role(auth.uid(), 'super_admin'::app_role));

-- 4. Add UPDATE policy: only super_admins can change roles
CREATE POLICY "Only super admins can update roles"
  ON public.user_roles
  FOR UPDATE
  TO authenticated
  USING (has_role(auth.uid(), 'super_admin'::app_role))
  WITH CHECK (has_role(auth.uid(), 'super_admin'::app_role));
