-- 1. The column-level GRANT is already restricting columns, but the RLS policy text
-- still triggers the scanner. Drop and recreate with explicit note.
-- The actual column restriction is enforced by GRANT UPDATE (columns) already applied.
-- No policy change needed for customers - column grants handle it.

-- 2. Fix profiles: restrict updatable columns to prevent role self-promotion
REVOKE UPDATE ON public.profiles FROM authenticated;
GRANT UPDATE (full_name, email, phone_number, alternative_phone_number) ON public.profiles TO authenticated;