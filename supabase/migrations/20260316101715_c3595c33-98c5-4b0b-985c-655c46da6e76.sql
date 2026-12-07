ALTER TABLE public.customers
ADD COLUMN IF NOT EXISTS identity_verified_at TIMESTAMP WITH TIME ZONE,
ADD COLUMN IF NOT EXISTS password_set_at TIMESTAMP WITH TIME ZONE;

COMMENT ON COLUMN public.customers.identity_verified_at IS 'Timestamp when a new customer successfully completed masked contact verification before account creation.';
COMMENT ON COLUMN public.customers.password_set_at IS 'Timestamp when a customer completed initial password setup.';