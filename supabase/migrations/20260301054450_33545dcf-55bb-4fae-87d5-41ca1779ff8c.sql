
-- Table to track bill generation runs
CREATE TABLE public.bill_generation_runs (
  id uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  billing_month date NOT NULL,
  bills_created integer NOT NULL DEFAULT 0,
  bills_updated integer NOT NULL DEFAULT 0,
  bills_skipped integer NOT NULL DEFAULT 0,
  total_amount numeric NOT NULL DEFAULT 0,
  total_customers integer NOT NULL DEFAULT 0,
  emails_sent integer NOT NULL DEFAULT 0,
  emails_failed integer NOT NULL DEFAULT 0,
  notification_channels text[] NOT NULL DEFAULT '{}',
  generated_by uuid NOT NULL,
  created_at timestamp with time zone NOT NULL DEFAULT now()
);

ALTER TABLE public.bill_generation_runs ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Admins can manage bill_generation_runs"
ON public.bill_generation_runs FOR ALL
USING (has_role(auth.uid(), 'admin'::app_role));
