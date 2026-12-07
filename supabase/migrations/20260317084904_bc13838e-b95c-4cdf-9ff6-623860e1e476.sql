-- Secure role assignment and support super admin privilege inheritance
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
BEGIN
  INSERT INTO public.profiles (id, email, full_name, role, phone_number, alternative_phone_number)
  VALUES (
    NEW.id,
    NEW.email,
    COALESCE(NEW.raw_user_meta_data->>'full_name', ''),
    'customer'::app_role,
    NEW.raw_user_meta_data->>'phone_number',
    NEW.raw_user_meta_data->>'alternative_phone_number'
  );

  INSERT INTO public.user_roles (user_id, role)
  VALUES (NEW.id, 'customer'::app_role)
  ON CONFLICT (user_id, role) DO NOTHING;

  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.has_role(_user_id uuid, _role app_role)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.user_roles
    WHERE user_id = _user_id
      AND (
        role = _role
        OR (role = 'super_admin'::app_role AND _role IN ('admin'::app_role, 'super_admin'::app_role))
      )
  )
$$;

CREATE POLICY "Super admins can view all roles"
ON public.user_roles
FOR SELECT
TO public
USING (public.has_role(auth.uid(), 'super_admin'::app_role));

CREATE POLICY "Super admins can view all profiles"
ON public.profiles
FOR SELECT
TO public
USING (public.has_role(auth.uid(), 'super_admin'::app_role));

CREATE POLICY "Super admins can view dev access logs"
ON public.dev_access_logs
FOR SELECT
TO authenticated
USING (public.has_role(auth.uid(), 'super_admin'::app_role));

-- Promote the existing primary admin account to super admin for the new dashboard
INSERT INTO public.user_roles (user_id, role)
SELECT 'ebdadc54-3337-4a8a-937d-64ff307ce364'::uuid, 'super_admin'::app_role
WHERE NOT EXISTS (
  SELECT 1
  FROM public.user_roles
  WHERE user_id = 'ebdadc54-3337-4a8a-937d-64ff307ce364'::uuid
    AND role = 'super_admin'::app_role
);

UPDATE public.profiles
SET role = 'super_admin'::app_role
WHERE id = 'ebdadc54-3337-4a8a-937d-64ff307ce364'::uuid;