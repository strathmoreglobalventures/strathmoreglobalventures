
-- Protect notification_logs from customer tampering
CREATE OR REPLACE FUNCTION public.protect_notification_log_fields()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  -- Admins can change anything
  IF EXISTS (
    SELECT 1 FROM public.user_roles
    WHERE user_id = auth.uid()
      AND role IN ('admin'::app_role, 'super_admin'::app_role)
  ) THEN
    RETURN NEW;
  END IF;

  -- Non-admins can only change is_read
  IF NEW.channel IS DISTINCT FROM OLD.channel
    OR NEW.status IS DISTINCT FROM OLD.status
    OR NEW.error_message IS DISTINCT FROM OLD.error_message
    OR NEW.sent_at IS DISTINCT FROM OLD.sent_at
    OR NEW.delivered_at IS DISTINCT FROM OLD.delivered_at
    OR NEW.message_content IS DISTINCT FROM OLD.message_content
    OR NEW.customer_id IS DISTINCT FROM OLD.customer_id
  THEN
    RAISE EXCEPTION 'Permission denied: can only update is_read';
  END IF;

  RETURN NEW;
END;
$$;

CREATE TRIGGER protect_notification_log_update
  BEFORE UPDATE ON public.notification_logs
  FOR EACH ROW
  EXECUTE FUNCTION public.protect_notification_log_fields();
