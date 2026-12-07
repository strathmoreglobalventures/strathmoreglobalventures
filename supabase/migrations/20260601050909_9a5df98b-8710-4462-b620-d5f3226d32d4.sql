ALTER TABLE public.customers
  ADD COLUMN IF NOT EXISTS qr_printed boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS qr_pasted boolean NOT NULL DEFAULT false;