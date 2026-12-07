
-- Table to store deactivated DVA history
CREATE TABLE public.customer_dva_history (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id uuid NOT NULL REFERENCES public.customers(id) ON DELETE CASCADE,
  account_number text NOT NULL,
  bank_name text NOT NULL,
  account_name text NOT NULL,
  paystack_customer_code text,
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  deactivated_at timestamp with time zone NOT NULL DEFAULT now(),
  deactivation_reason text DEFAULT 'name_change'
);

-- RLS
ALTER TABLE public.customer_dva_history ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Admins can manage dva history"
  ON public.customer_dva_history
  FOR ALL
  TO authenticated
  USING (has_role(auth.uid(), 'admin'::app_role));

CREATE POLICY "Customers can view own dva history"
  ON public.customer_dva_history
  FOR SELECT
  TO authenticated
  USING (customer_id IN (
    SELECT id FROM customers WHERE user_id = auth.uid()
  ));
