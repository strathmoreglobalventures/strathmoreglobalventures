
CREATE TABLE public.dev_access_logs (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  customer_unique_id INTEGER NOT NULL,
  customer_id UUID REFERENCES public.customers(id) ON DELETE SET NULL,
  accessed_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  ip_address TEXT
);

ALTER TABLE public.dev_access_logs ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Admins can view dev access logs"
ON public.dev_access_logs
FOR SELECT
TO authenticated
USING (public.has_role(auth.uid(), 'admin'));

CREATE POLICY "Allow service role insert"
ON public.dev_access_logs
FOR INSERT
TO authenticated
WITH CHECK (true);
