DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_publication_tables 
    WHERE pubname = 'supabase_realtime' AND tablename = 'payment_requests'
  ) THEN
    ALTER PUBLICATION supabase_realtime DROP TABLE public.payment_requests;
  END IF;
  
  IF EXISTS (
    SELECT 1 FROM pg_publication_tables 
    WHERE pubname = 'supabase_realtime' AND tablename = 'payment_notifications'
  ) THEN
    ALTER PUBLICATION supabase_realtime DROP TABLE public.payment_notifications;
  END IF;
  
  IF EXISTS (
    SELECT 1 FROM pg_publication_tables 
    WHERE pubname = 'supabase_realtime' AND tablename = 'customer_edit_logs'
  ) THEN
    ALTER PUBLICATION supabase_realtime DROP TABLE public.customer_edit_logs;
  END IF;
END $$;