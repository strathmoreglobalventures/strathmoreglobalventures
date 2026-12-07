
-- Fix the payment_requests foreign key constraint
-- Drop the incorrect foreign key that references auth.users
ALTER TABLE payment_requests DROP CONSTRAINT IF EXISTS payment_requests_customer_id_fkey;
ALTER TABLE payment_requests DROP CONSTRAINT IF EXISTS payment_requests_admin_id_fkey;

-- The customer_id and admin_id columns should NOT reference auth.users
-- They store UUIDs of customers table records and are not true foreign keys in this schema
-- Just ensure the columns exist without constraints that break the flow
