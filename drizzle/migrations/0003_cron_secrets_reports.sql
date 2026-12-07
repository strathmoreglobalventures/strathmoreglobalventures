INSERT INTO public.internal_cron_secrets (name, secret)
VALUES ('revenue-report', encode(gen_random_bytes(32), 'hex')),
       ('expense-report', encode(gen_random_bytes(32), 'hex'))
ON CONFLICT (name) DO NOTHING;

SELECT cron.unschedule('daily-revenue-report-2358');
SELECT cron.schedule('daily-revenue-report-2358', '58 22 * * *', $cron$
  select net.http_post(
    url := 'https://nllkahqtlghehndclpjw.supabase.co/functions/v1/send-revenue-report',
    headers := jsonb_build_object(
      'Content-Type','application/json',
      'apikey','eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im5sbGthaHF0bGdoZWhuZGNscGp3Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3NjgxMDgwNzUsImV4cCI6MjA4MzY4NDA3NX0.atIPnr4cgoQ2RhzArUkV905bwIUJJ7rKjJffJiycgB0',
      'x-cron-secret',(select secret from public.internal_cron_secrets where name='revenue-report')),
    body := jsonb_build_object(
      'source', 'cron',
      'scheduled_at', now()::text,
      'recipients', jsonb_build_array('chigemezuemmanuel641@gmail.com', 'adekoyejofafunmi25@yahoo.com')
    )
  );
$cron$);

SELECT cron.unschedule('send-monthly-expense-report');
SELECT cron.schedule('send-monthly-expense-report', '57 23 * * *', $cron$
  select net.http_post(
    url := 'https://nllkahqtlghehndclpjw.supabase.co/functions/v1/send-monthly-expense-report',
    headers := jsonb_build_object(
      'Content-Type','application/json',
      'apikey','eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im5sbGthaHF0bGdoZWhuZGNscGp3Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3NjgxMDgwNzUsImV4cCI6MjA4MzY4NDA3NX0.atIPnr4cgoQ2RhzArUkV905bwIUJJ7rKjJffJiycgB0',
      'x-cron-secret',(select secret from public.internal_cron_secrets where name='expense-report')),
    body := jsonb_build_object('scheduled', true)
  );
$cron$);