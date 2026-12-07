
-- Create price_audit_log table for tracking price changes
CREATE TABLE public.price_audit_log (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  admin_id uuid NOT NULL,
  action text NOT NULL,
  housing_type text NOT NULL,
  housing_subtype text NOT NULL,
  old_price numeric,
  new_price numeric,
  created_at timestamp with time zone NOT NULL DEFAULT now()
);

ALTER TABLE public.price_audit_log ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Admins can manage price audit logs"
  ON public.price_audit_log
  FOR ALL
  TO authenticated
  USING (has_role(auth.uid(), 'admin'::app_role));
