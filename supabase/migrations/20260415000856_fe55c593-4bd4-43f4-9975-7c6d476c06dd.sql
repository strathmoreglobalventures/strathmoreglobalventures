-- Create a trigger function to automatically log customer profile edits
CREATE OR REPLACE FUNCTION public.log_customer_profile_edits()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  field_pairs text[][] := ARRAY[
    ARRAY['full_name', 'Full Name'],
    ARRAY['email', 'Email'],
    ARRAY['whatsapp_number', 'WhatsApp Number'],
    ARRAY['mobile_number', 'Mobile Number'],
    ARRAY['business_name', 'Business Name'],
    ARRAY['contact_person_first_name', 'Contact First Name'],
    ARRAY['contact_person_last_name', 'Contact Last Name'],
    ARRAY['contact_person_email', 'Contact Email'],
    ARRAY['contact_person_mobile', 'Contact Mobile'],
    ARRAY['contact_person_whatsapp', 'Contact WhatsApp'],
    ARRAY['contact_person_position', 'Contact Position']
  ];
  pair text[];
  old_val text;
  new_val text;
BEGIN
  -- Only log when a customer is updating their own record (not admin)
  IF NOT EXISTS (
    SELECT 1 FROM public.user_roles
    WHERE user_id = auth.uid()
      AND role IN ('admin'::app_role, 'super_admin'::app_role)
  ) THEN
    FOREACH pair SLICE 1 IN ARRAY field_pairs LOOP
      EXECUTE format('SELECT ($1).%I::text, ($2).%I::text', pair[1], pair[1])
        INTO old_val, new_val
        USING OLD, NEW;
      IF old_val IS DISTINCT FROM new_val THEN
        INSERT INTO public.customer_edit_logs (customer_id, field_name, old_value, new_value)
        VALUES (NEW.id, pair[2], old_val, new_val);
      END IF;
    END LOOP;
  END IF;
  RETURN NEW;
END;
$$;

-- Attach the trigger
CREATE TRIGGER log_customer_edits_trigger
AFTER UPDATE ON public.customers
FOR EACH ROW
EXECUTE FUNCTION public.log_customer_profile_edits();