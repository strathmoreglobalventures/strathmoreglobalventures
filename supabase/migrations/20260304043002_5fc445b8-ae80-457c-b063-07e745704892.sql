
-- Add unique constraint on paystack_dva_account_name to enforce uniqueness at DB level
CREATE UNIQUE INDEX idx_customers_dva_account_name_unique 
ON public.customers (lower(paystack_dva_account_name)) 
WHERE paystack_dva_account_name IS NOT NULL;
