CREATE TABLE public.backup_runs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  triggered_by uuid,
  mode text NOT NULL DEFAULT 'manual',
  formats text[] NOT NULL DEFAULT ARRAY['csv']::text[],
  csv_path text,
  pdf_path text,
  row_counts jsonb NOT NULL DEFAULT '{}'::jsonb,
  total_rows integer NOT NULL DEFAULT 0,
  total_bytes bigint NOT NULL DEFAULT 0,
  status text NOT NULL DEFAULT 'success',
  error text
);

GRANT SELECT ON public.backup_runs TO authenticated;
GRANT ALL ON public.backup_runs TO service_role;

ALTER TABLE public.backup_runs ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Admins can view backup runs"
ON public.backup_runs FOR SELECT TO authenticated
USING (public.is_admin_or_super_admin(auth.uid()));

CREATE INDEX idx_backup_runs_created_at ON public.backup_runs (created_at DESC);

CREATE POLICY "Admins can read backup files"
ON storage.objects FOR SELECT TO authenticated
USING (bucket_id = 'data-backups' AND public.is_admin_or_super_admin(auth.uid()));