CREATE TABLE public.admin_password_audit_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_id uuid,
  actor_email text,
  actor_role text,
  action text NOT NULL,
  details jsonb NOT NULL DEFAULT '{}'::jsonb,
  success boolean NOT NULL,
  ip_address text,
  user_agent text,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.admin_password_audit_logs TO authenticated;
GRANT ALL ON public.admin_password_audit_logs TO service_role;
ALTER TABLE public.admin_password_audit_logs ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Admins can view password audit logs" ON public.admin_password_audit_logs
FOR SELECT TO authenticated USING (public.is_admin_or_super_admin(auth.uid()));
CREATE INDEX idx_admin_pw_audit_created ON public.admin_password_audit_logs (created_at DESC);