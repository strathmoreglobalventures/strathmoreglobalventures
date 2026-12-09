-- 1. Ensure the internal cron secret for the billing email queue exists
INSERT INTO public.internal_cron_secrets (name, secret)
VALUES ('bill-email-queue', encode(extensions.gen_random_bytes(32), 'hex'))
ON CONFLICT (name) DO NOTHING;

-- 2. Unschedule any prior instance of this job
SELECT cron.unschedule('daily-bill-email-queue-continuation');

-- 3. Schedule the morning continuation at 07:00 UTC (08:00 AM WAT / Lagos time) daily
SELECT cron.schedule(
  'daily-bill-email-queue-continuation',
  '0 7 * * *',
  $cron$
  SELECT net.http_post(
    url := 'https://nllkahqtlghehndclpjw.supabase.co/functions/v1/send-bulk-bill-emails',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'apikey', 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im5sbGthaHF0bGdoZWhuZGNscGp3Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3NjgxMDgwNzUsImV4cCI6MjA4MzY4NDA3NX0.atIPnr4cgoQ2RhzArUkV905bwIUJJ7rKjJffJiycgB0',
      'x-cron-secret', (SELECT secret FROM public.internal_cron_secrets WHERE name = 'bill-email-queue')
    ),
    body := '{"source": "cron"}'::jsonb
  ) AS request_id;
  $cron$
);
