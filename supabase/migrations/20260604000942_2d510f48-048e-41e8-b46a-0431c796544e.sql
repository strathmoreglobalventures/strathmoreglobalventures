
CREATE TABLE public.customer_login_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id uuid REFERENCES public.customers(id) ON DELETE SET NULL,
  customer_unique_id text,
  customer_full_name text,
  user_id uuid,
  login_method text,
  user_agent text,
  ip_address text,
  device_type text,
  success boolean NOT NULL DEFAULT true,
  logged_in_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT, INSERT ON public.customer_login_logs TO authenticated;
GRANT SELECT, INSERT ON public.customer_login_logs TO anon;
GRANT ALL ON public.customer_login_logs TO service_role;

ALTER TABLE public.customer_login_logs ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Admins can view all customer login logs"
ON public.customer_login_logs FOR SELECT
TO authenticated
USING (public.is_admin_or_super_admin(auth.uid()));

CREATE POLICY "Service role can insert login logs"
ON public.customer_login_logs FOR INSERT
TO anon, authenticated
WITH CHECK (true);

CREATE INDEX idx_customer_login_logs_logged_in_at ON public.customer_login_logs (logged_in_at DESC);
CREATE INDEX idx_customer_login_logs_customer_id ON public.customer_login_logs (customer_id);
