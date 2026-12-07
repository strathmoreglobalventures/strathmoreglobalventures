
ALTER TABLE public.admin_sessions
ADD COLUMN IF NOT EXISTS street_name text,
ADD COLUMN IF NOT EXISTS community_name text,
ADD COLUMN IF NOT EXISTS local_government text,
ADD COLUMN IF NOT EXISTS state_name text,
ADD COLUMN IF NOT EXISTS continent text;
