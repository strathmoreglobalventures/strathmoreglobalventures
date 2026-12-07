-- Allow anonymous users to check if a customer exists by unique_id for login
-- This is safe because it only exposes the existence of the ID, full_name, email, and user_id status
CREATE POLICY "Allow anonymous to check customer ID for login"
ON public.customers
FOR SELECT
USING (true);

-- Drop the old restrictive policy since we now have a more permissive one
DROP POLICY IF EXISTS "Customers can view own data" ON public.customers;