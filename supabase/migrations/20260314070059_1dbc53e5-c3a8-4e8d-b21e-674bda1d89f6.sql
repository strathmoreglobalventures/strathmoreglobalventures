
-- Create the trigger on auth.users to auto-create profile and role on signup
CREATE OR REPLACE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_new_user();

-- Insert missing customer roles for existing users who have no role entry
INSERT INTO public.user_roles (user_id, role)
SELECT au.id, 'customer'::app_role
FROM auth.users au
LEFT JOIN public.user_roles ur ON ur.user_id = au.id
WHERE ur.id IS NULL
  AND NOT EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = au.id);
