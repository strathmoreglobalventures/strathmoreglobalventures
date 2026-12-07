
CREATE TABLE IF NOT EXISTS public.paystack_webhook_events (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  event_type TEXT NOT NULL,
  reference TEXT NOT NULL,
  payload JSONB,
  processed_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS paystack_webhook_events_event_ref_uidx
  ON public.paystack_webhook_events (event_type, reference);

CREATE INDEX IF NOT EXISTS paystack_webhook_events_created_at_idx
  ON public.paystack_webhook_events (created_at DESC);

GRANT ALL ON public.paystack_webhook_events TO service_role;

ALTER TABLE public.paystack_webhook_events ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Service role manages webhook events"
  ON public.paystack_webhook_events
  FOR ALL
  TO service_role
  USING (true)
  WITH CHECK (true);
