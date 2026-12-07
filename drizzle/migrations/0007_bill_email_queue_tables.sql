CREATE TABLE public.bill_email_batches (
  id uuid primary key default gen_random_uuid(),
  billing_month date not null,
  scope text not null default 'all',
  estate_id uuid,
  street_id uuid,
  estate_name text,
  street_name text,
  created_by uuid,
  status text not null default 'active',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

CREATE TABLE public.bill_email_queue (
  id uuid primary key default gen_random_uuid(),
  batch_id uuid not null references public.bill_email_batches(id) on delete cascade,
  billing_month date not null,
  customer_id uuid not null,
  customer_name text not null,
  customer_email text,
  estate_name text,
  street_name text,
  house_number text,
  bill_reference text not null,
  amount_due numeric not null default 0,
  status text not null default 'queued',
  fail_reason text,
  attempts integer not null default 0,
  scheduled_date date not null,
  sent_at timestamptz,
  created_at timestamptz not null default now()
);

CREATE TABLE public.email_daily_usage (
  usage_date date primary key,
  emails_sent integer not null default 0,
  updated_at timestamptz not null default now()
);

CREATE INDEX idx_bill_email_queue_batch ON public.bill_email_queue (batch_id, status);
CREATE INDEX idx_bill_email_queue_pending ON public.bill_email_queue (scheduled_date, status);

GRANT SELECT, INSERT ON public.bill_email_batches TO authenticated;
GRANT ALL ON public.bill_email_batches TO service_role;
GRANT SELECT, INSERT ON public.bill_email_queue TO authenticated;
GRANT ALL ON public.bill_email_queue TO service_role;
GRANT SELECT ON public.email_daily_usage TO authenticated;
GRANT ALL ON public.email_daily_usage TO service_role;

ALTER TABLE public.bill_email_batches ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bill_email_queue ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.email_daily_usage ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Admins can view bill email batches"
  ON public.bill_email_batches FOR SELECT TO authenticated
  USING (public.is_admin_or_super_admin(auth.uid()));

CREATE POLICY "Admins can view bill email queue log"
  ON public.bill_email_queue FOR SELECT TO authenticated
  USING (public.is_admin_or_super_admin(auth.uid()));

CREATE POLICY "Admins can view email daily usage"
  ON public.email_daily_usage FOR SELECT TO authenticated
  USING (public.is_admin_or_super_admin(auth.uid()));

CREATE OR REPLACE FUNCTION public.set_updated_at_email_batches()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO 'public'
AS $function$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$function$;

CREATE TRIGGER update_bill_email_batches_updated_at
  BEFORE UPDATE ON public.bill_email_batches
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at_email_batches();