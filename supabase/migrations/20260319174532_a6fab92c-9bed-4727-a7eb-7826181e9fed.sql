-- 1. CRITICAL: Remove policy that lets any user grant themselves admin
DROP POLICY IF EXISTS "Users can insert their own role" ON public.user_roles;

-- Replace with admin-only role assignment
CREATE POLICY "Only admins can assign roles"
ON public.user_roles
FOR INSERT
TO authenticated
WITH CHECK (public.has_role(auth.uid(), 'admin'::app_role));

-- 2. CRITICAL: Remove anonymous read-all policy on customers
DROP POLICY IF EXISTS "Allow anonymous to check customer ID for login" ON public.customers;

-- 3. CRITICAL: Fix customer update policy to remove user_id IS NULL condition
DROP POLICY IF EXISTS "Customers can update their own data" ON public.customers;

CREATE POLICY "Customers can update their own data"
ON public.customers
FOR UPDATE
TO authenticated
USING (user_id = auth.uid())
WITH CHECK (user_id = auth.uid());