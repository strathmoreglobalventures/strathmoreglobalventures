-- Fix user_roles: block DELETE and UPDATE, and make INSERT more restrictive
DROP POLICY IF EXISTS "Only admins can assign roles" ON public.user_roles;

CREATE POLICY "Only admins can assign roles"
ON public.user_roles
FOR INSERT
TO authenticated
WITH CHECK (
  EXISTS (
    SELECT 1 FROM public.user_roles ur
    WHERE ur.user_id = auth.uid()
    AND ur.role IN ('admin'::app_role, 'super_admin'::app_role)
  )
  AND user_id <> auth.uid()
);

-- Fix contact-attachments storage policies
DROP POLICY IF EXISTS "Anyone can upload contact attachments" ON storage.objects;
DROP POLICY IF EXISTS "Anyone can view contact attachments" ON storage.objects;
DROP POLICY IF EXISTS "Authenticated users can upload contact attachments" ON storage.objects;
DROP POLICY IF EXISTS "Authenticated users can read own contact attachments" ON storage.objects;
DROP POLICY IF EXISTS "Admins can read contact attachments" ON storage.objects;

CREATE POLICY "Authenticated users can upload contact attachments"
ON storage.objects
FOR INSERT
TO authenticated
WITH CHECK (bucket_id = 'contact-attachments');

CREATE POLICY "Admins can read contact attachments"
ON storage.objects
FOR SELECT
TO authenticated
USING (
  bucket_id = 'contact-attachments'
  AND EXISTS (
    SELECT 1 FROM public.user_roles
    WHERE user_id = auth.uid()
    AND role IN ('admin'::app_role, 'super_admin'::app_role)
  )
);