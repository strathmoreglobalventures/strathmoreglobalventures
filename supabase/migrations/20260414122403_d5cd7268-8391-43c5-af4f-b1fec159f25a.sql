
-- 1. Fix contact-attachments: remove overly permissive SELECT policy
DROP POLICY IF EXISTS "Service role can read contact attachments" ON storage.objects;

-- 2. Ensure only admins can read contact attachments
-- (The "Admins can read contact attachments" policy may already exist, recreate to be safe)
DROP POLICY IF EXISTS "Admins can read contact attachments" ON storage.objects;
CREATE POLICY "Admins can read contact attachments"
  ON storage.objects
  FOR SELECT
  TO authenticated
  USING (
    bucket_id = 'contact-attachments'
    AND public.has_role(auth.uid(), 'admin'::public.app_role)
  );

-- 3. Add DELETE policy for contact-attachments (admin only)
DROP POLICY IF EXISTS "Admins can delete contact attachments" ON storage.objects;
CREATE POLICY "Admins can delete contact attachments"
  ON storage.objects
  FOR DELETE
  TO authenticated
  USING (
    bucket_id = 'contact-attachments'
    AND public.has_role(auth.uid(), 'admin'::public.app_role)
  );

-- 4. Add UPDATE policy for contact-attachments (admin only)
DROP POLICY IF EXISTS "Admins can update contact attachments" ON storage.objects;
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

-- 5. Allow customers to view their own edit logs
CREATE POLICY "Customers can view own edit logs"
  ON public.customer_edit_logs
  FOR SELECT
  TO authenticated
  USING (
    customer_id IN (
      SELECT id FROM public.customers WHERE user_id = auth.uid()
    )
  );
