CREATE TABLE public.internal_cron_secrets (
  name text PRIMARY KEY,
  secret text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
REVOKE ALL ON public.internal_cron_secrets FROM anon, authenticated;
GRANT ALL ON public.internal_cron_secrets TO service_role;
ALTER TABLE public.internal_cron_secrets ENABLE ROW LEVEL SECURITY;

INSERT INTO public.internal_cron_secrets (name, secret)
VALUES ('data-backup', encode(extensions.gen_random_bytes(32), 'hex'))
ON CONFLICT (name) DO NOTHING;

SELECT cron.unschedule('nightly-data-backup');
SELECT cron.schedule('nightly-data-backup', '45 22 * * *', $$
  select net.http_post(
    url:='https://nllkahqtlghehndclpjw.supabase.co/functions/v1/create-data-backup',
    headers:=jsonb_build_object(
      'Content-Type','application/json',
      'apikey','eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im5sbGthaHF0bGdoZWhuZGNscGp3Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3NjgxMDgwNzUsImV4cCI6MjA4MzY4NDA3NX0.atIPnr4cgoQ2RhzArUkV905bwIUJJ7rKjJffJiycgB0',
      'x-cron-secret',(select secret from public.internal_cron_secrets where name='data-backup')),
    body:='{"source":"cron","formats":["csv","pdf"]}'::jsonb
  ) as request_id;
$$);