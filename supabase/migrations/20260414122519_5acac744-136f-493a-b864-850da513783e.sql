
-- Fix: restrict INSERT on contact-attachments to admins only
-- The contact form uses the Edge Function with service-role (bypasses RLS), so this won't break anything
DROP POLICY IF EXISTS "Authenticated users can upload contact attachments" ON storage.objects;
DROP POLICY IF EXISTS "Anyone can upload contact attachments" ON storage.objects;

-- Find and drop any INSERT policy on contact-attachments
DO $$
DECLARE
  pol RECORD;
BEGIN
  FOR pol IN
    SELECT policyname FROM pg_policies
    WHERE tablename = 'objects' AND schemaname = 'storage' AND cmd = 'INSERT'
    AND qual::text LIKE '%contact-attachments%' OR with_check::text LIKE '%contact-attachments%'
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON storage.objects', pol.policyname);
  END LOOP;
END $$;

-- Create admin-only INSERT policy
CREATE POLICY "Admins can upload contact attachments"
  ON storage.objects
  FOR INSERT
  TO authenticated
  WITH CHECK (
    bucket_id = 'contact-attachments'
    AND public.has_role(auth.uid(), 'admin'::public.app_role)
  );
