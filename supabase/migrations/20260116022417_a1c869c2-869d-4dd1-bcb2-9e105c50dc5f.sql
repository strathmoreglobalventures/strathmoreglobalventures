-- Add columns for Paystack DVA details on customers
ALTER TABLE public.customers
ADD COLUMN IF NOT EXISTS paystack_customer_code TEXT,
ADD COLUMN IF NOT EXISTS paystack_dva_account_number TEXT,
ADD COLUMN IF NOT EXISTS paystack_dva_bank_name TEXT,
ADD COLUMN IF NOT EXISTS paystack_dva_account_name TEXT;

-- Add bedroom_units column to housing_numbers for residential flats
ALTER TABLE public.housing_numbers
ADD COLUMN IF NOT EXISTS bedroom_units INTEGER DEFAULT NULL;