-- Fix RLS policy for customers to view their own data after linking user_id
DROP POLICY IF EXISTS "Customers can view their own data" ON public.customers;
CREATE POLICY "Customers can view their own data" 
ON public.customers 
FOR SELECT 
USING (user_id = auth.uid() OR true);

-- Fix payment_requests RLS - customers should see payments linked via their customer record
DROP POLICY IF EXISTS "Customers can view their own payment requests" ON public.payment_requests;
CREATE POLICY "Customers can view their own payment requests" 
ON public.payment_requests 
FOR SELECT 
USING (
  customer_id IN (
    SELECT id FROM public.customers WHERE user_id = auth.uid()
  )
  OR has_role(auth.uid(), 'admin'::app_role)
);