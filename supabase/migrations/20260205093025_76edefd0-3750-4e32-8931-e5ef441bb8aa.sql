-- Fix RLS policy for customers - remove the OR true which causes 406 errors
DROP POLICY IF EXISTS "Customers can view their own data" ON public.customers;
CREATE POLICY "Customers can view their own data" 
ON public.customers 
FOR SELECT 
USING (user_id = auth.uid());

-- Allow admins to view all customers
DROP POLICY IF EXISTS "Admins can view all customers" ON public.customers;
CREATE POLICY "Admins can view all customers" 
ON public.customers 
FOR SELECT 
USING (has_role(auth.uid(), 'admin'::app_role));

-- Allow customers to update their own record (for linking user_id)
DROP POLICY IF EXISTS "Customers can update their own data" ON public.customers;
CREATE POLICY "Customers can update their own data" 
ON public.customers 
FOR UPDATE 
USING (user_id = auth.uid() OR user_id IS NULL);

-- Allow authenticated users to update customer records to link user_id during signup
DROP POLICY IF EXISTS "Authenticated users can link customer accounts" ON public.customers;
CREATE POLICY "Authenticated users can link customer accounts" 
ON public.customers 
FOR UPDATE 
USING (user_id IS NULL)
WITH CHECK (user_id = auth.uid());

-- Fix user_roles insert policy for customers
DROP POLICY IF EXISTS "Users can insert their own role" ON public.user_roles;
CREATE POLICY "Users can insert their own role" 
ON public.user_roles 
FOR INSERT 
WITH CHECK (user_id = auth.uid());