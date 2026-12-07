-- Add customer_number column to profiles table
ALTER TABLE public.profiles ADD COLUMN customer_number SERIAL;

-- Create a unique index on customer_number for customers only
CREATE UNIQUE INDEX idx_profiles_customer_number ON public.profiles(customer_number) WHERE role = 'customer';

-- Add refunded_at column to payment_requests for tracking refunds
ALTER TABLE public.payment_requests ADD COLUMN refunded_at timestamp with time zone;

-- Add refund_reference column to store Paystack refund reference
ALTER TABLE public.payment_requests ADD COLUMN refund_reference text;