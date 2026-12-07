
CREATE POLICY "Admins can update contact attachments"
  ON storage.objects
  FOR UPDATE
  TO authenticated
  USING (
    bucket_id = 'contact-attachments'
    AND public.has_role(auth.uid(), 'admin'::public.app_role)
  )
  WITH CHECK (
    bucket_id = 'contact-attachments'
    AND public.has_role(auth.uid(), 'admin'::public.app_role)
  );
