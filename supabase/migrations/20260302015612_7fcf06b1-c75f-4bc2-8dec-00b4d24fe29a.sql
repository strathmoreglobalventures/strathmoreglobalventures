
-- Add title field for residential customers
ALTER TABLE public.customers ADD COLUMN IF NOT EXISTS title text;

-- Add business/organization fields for commercial/institution customers
ALTER TABLE public.customers ADD COLUMN IF NOT EXISTS business_name text;
ALTER TABLE public.customers ADD COLUMN IF NOT EXISTS contact_person_first_name text;
ALTER TABLE public.customers ADD COLUMN IF NOT EXISTS contact_person_last_name text;
ALTER TABLE public.customers ADD COLUMN IF NOT EXISTS contact_person_email text;
ALTER TABLE public.customers ADD COLUMN IF NOT EXISTS contact_person_mobile text;
ALTER TABLE public.customers ADD COLUMN IF NOT EXISTS contact_person_whatsapp text;
ALTER TABLE public.customers ADD COLUMN IF NOT EXISTS contact_person_position text;

-- Add property spaces as JSONB array (e.g. [{"space_name": "Shop 1", "units_occupied": 2}])
ALTER TABLE public.customers ADD COLUMN IF NOT EXISTS property_spaces jsonb DEFAULT '[]'::jsonb;

-- Add pre-digital arrear flag to customer_bills to distinguish legacy arrears from digital billing
ALTER TABLE public.customer_bills ADD COLUMN IF NOT EXISTS is_pre_digital boolean NOT NULL DEFAULT false;
