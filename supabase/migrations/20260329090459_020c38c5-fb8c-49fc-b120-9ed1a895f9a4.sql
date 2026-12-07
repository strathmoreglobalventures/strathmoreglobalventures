UPDATE payment_notifications SET is_read = true WHERE is_read = false;
UPDATE admin_messages SET is_read = true WHERE is_read = false;
UPDATE notification_logs SET is_read = true WHERE is_read = false;
UPDATE customer_edit_logs SET is_read = true WHERE is_read = false;