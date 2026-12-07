
DROP POLICY IF EXISTS "Admins can view expense receipts" ON storage.objects;
CREATE POLICY "Admins can view expense receipts"
  ON storage.objects FOR SELECT TO authenticated
  USING (
    bucket_id = 'expense-receipts'
    AND (public.has_role(auth.uid(), 'admin') OR public.has_role(auth.uid(), 'super_admin'))
  );

DROP POLICY IF EXISTS "Admins can upload expense receipts" ON storage.objects;
CREATE POLICY "Admins can upload expense receipts"
  ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'expense-receipts'
    AND (public.has_role(auth.uid(), 'admin') OR public.has_role(auth.uid(), 'super_admin'))
  );

DROP POLICY IF EXISTS "Admins can update expense receipts" ON storage.objects;
CREATE POLICY "Admins can update expense receipts"
  ON storage.objects FOR UPDATE TO authenticated
  USING (
    bucket_id = 'expense-receipts'
    AND (public.has_role(auth.uid(), 'admin') OR public.has_role(auth.uid(), 'super_admin'))
  );

DROP POLICY IF EXISTS "Admins can delete expense receipts" ON storage.objects;
CREATE POLICY "Admins can delete expense receipts"
  ON storage.objects FOR DELETE TO authenticated
  USING (
    bucket_id = 'expense-receipts'
    AND (public.has_role(auth.uid(), 'admin') OR public.has_role(auth.uid(), 'super_admin'))
  );
