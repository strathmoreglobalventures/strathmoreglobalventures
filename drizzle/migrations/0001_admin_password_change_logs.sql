CREATE TABLE public.admin_password_change_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  admin_id uuid NOT NULL,
  admin_email text,
  admin_name text,
  admin_role text,
  user_agent text,
  changed_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT, INSERT ON public.admin_password_change_logs TO authenticated;
GRANT ALL ON public.admin_password_change_logs TO service_role;

ALTER TABLE public.admin_password_change_logs ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Admins can view password change logs"
ON public.admin_password_change_logs
FOR SELECT
TO authenticated
USING (public.is_admin_or_super_admin(auth.uid()));

CREATE POLICY "Admins can record their own password change"
ON public.admin_password_change_logs
FOR INSERT
TO authenticated
WITH CHECK (auth.uid() = admin_id AND public.is_admin_or_super_admin(auth.uid()));

CREATE INDEX idx_admin_password_change_logs_changed_at ON public.admin_password_change_logs (changed_at DESC);