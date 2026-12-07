CREATE TABLE public.developer_gate_settings (
  id smallint PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  is_locked boolean NOT NULL DEFAULT false,
  message text NOT NULL DEFAULT 'Admin portal access is temporarily paused. Please check back soon.',
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.developer_gate_settings TO anon, authenticated;
GRANT ALL ON public.developer_gate_settings TO service_role;
ALTER TABLE public.developer_gate_settings ENABLE ROW LEVEL SECURITY;
CREATE POLICY developer_gate_settings_public_read
  ON public.developer_gate_settings
  FOR SELECT
  TO anon, authenticated
  USING (true);
INSERT INTO public.developer_gate_settings (id) VALUES (1);
ALTER PUBLICATION supabase_realtime ADD TABLE public.developer_gate_settings;
COMMENT ON TABLE public.developer_gate_settings IS 'Singleton public admin lock status; mutations are restricted to the protected developer-gate-control Edge Function.';