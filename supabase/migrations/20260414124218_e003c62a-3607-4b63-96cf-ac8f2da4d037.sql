
-- 1. Create a SECURITY DEFINER function to check admin status without hitting RLS
CREATE OR REPLACE FUNCTION public.is_admin_or_super_admin(_user_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.user_roles
    WHERE user_id = _user_id
      AND role IN ('admin'::app_role, 'super_admin'::app_role)
  )
$$;

-- 2. Fix the recursive "Admins can view all roles" policy
DROP POLICY IF EXISTS "Admins can view all roles" ON public.user_roles;
CREATE POLICY "Admins can view all roles"
  ON public.user_roles
  FOR SELECT
  TO authenticated
  USING (public.is_admin_or_super_admin(auth.uid()));

-- 3. Remove stale public-scoped SELECT policies on user_roles
DROP POLICY IF EXISTS "Super admins can view all roles" ON public.user_roles;
DROP POLICY IF EXISTS "Users can view their own roles" ON public.user_roles;

-- Recreate super admin view with authenticated scope
CREATE POLICY "Super admins can view all roles"
  ON public.user_roles
  FOR SELECT
  TO authenticated
  USING (public.has_role(auth.uid(), 'super_admin'::app_role));

-- 4. Fix DELETE/UPDATE on user_roles to use SECURITY DEFINER function too
DROP POLICY IF EXISTS "Only super admins can delete roles" ON public.user_roles;
CREATE POLICY "Only super admins can delete roles"
  ON public.user_roles
  FOR DELETE
  TO authenticated
  USING (public.is_admin_or_super_admin(auth.uid()) AND public.has_role(auth.uid(), 'super_admin'::app_role));

DROP POLICY IF EXISTS "Only super admins can update roles" ON public.user_roles;
CREATE POLICY "Only super admins can update roles"
  ON public.user_roles
  FOR UPDATE
  TO authenticated
  USING (public.has_role(auth.uid(), 'super_admin'::app_role))
  WITH CHECK (public.has_role(auth.uid(), 'super_admin'::app_role));

-- 5. Clean up stale public-scoped policies on payment_requests
DROP POLICY IF EXISTS "Admins can create payment requests" ON public.payment_requests;
DROP POLICY IF EXISTS "Admins can update payment requests" ON public.payment_requests;
DROP POLICY IF EXISTS "Admins can view all payment requests" ON public.payment_requests;
DROP POLICY IF EXISTS "Customers can view their own payment requests" ON public.payment_requests;

-- 6. Drop the redundant restrictive INSERT policy on user_roles
DROP POLICY IF EXISTS "Only super admins can insert roles restrictive" ON public.user_roles;
