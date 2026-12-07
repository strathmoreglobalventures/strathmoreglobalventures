
CREATE TABLE public.customer_edit_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id uuid NOT NULL REFERENCES public.customers(id) ON DELETE CASCADE,
  field_name text NOT NULL,
  old_value text,
  new_value text,
  edited_at timestamp with time zone NOT NULL DEFAULT now(),
  is_read boolean NOT NULL DEFAULT false
);

ALTER TABLE public.customer_edit_logs ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Admins can manage customer_edit_logs"
  ON public.customer_edit_logs
  FOR ALL
  TO authenticated
  USING (public.has_role(auth.uid(), 'admin'));

CREATE POLICY "Customers can insert own edit logs"
  ON public.customer_edit_logs
  FOR INSERT
  TO authenticated
  WITH CHECK (customer_id IN (SELECT id FROM public.customers WHERE user_id = auth.uid()));
