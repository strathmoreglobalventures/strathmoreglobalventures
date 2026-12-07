-- Add phone number columns to profiles table
ALTER TABLE public.profiles 
ADD COLUMN phone_number TEXT,
ADD COLUMN alternative_phone_number TEXT;