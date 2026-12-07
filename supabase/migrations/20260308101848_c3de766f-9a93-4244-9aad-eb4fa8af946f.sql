
-- Create storage bucket for contact form file uploads
INSERT INTO storage.buckets (id, name, public) VALUES ('contact-attachments', 'contact-attachments', false);

-- Allow anyone to upload to contact-attachments bucket
CREATE POLICY "Anyone can upload contact attachments" ON storage.objects
  FOR INSERT TO anon, authenticated
  WITH CHECK (bucket_id = 'contact-attachments');

-- Allow service role to read attachments
CREATE POLICY "Service role can read contact attachments" ON storage.objects
  FOR SELECT TO authenticated
  USING (bucket_id = 'contact-attachments');
