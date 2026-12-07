-- Create property pricing table
CREATE TABLE public.property_pricing (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  housing_type TEXT NOT NULL,
  housing_subtype TEXT NOT NULL,
  price NUMERIC NOT NULL DEFAULT 0,
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  UNIQUE(housing_type, housing_subtype)
);

-- Enable RLS
ALTER TABLE public.property_pricing ENABLE ROW LEVEL SECURITY;

-- Policies for admins to manage pricing
CREATE POLICY "Admins can view pricing" ON public.property_pricing
  FOR SELECT USING (
    EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = auth.uid() AND role = 'admin')
  );

CREATE POLICY "Admins can insert pricing" ON public.property_pricing
  FOR INSERT WITH CHECK (
    EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = auth.uid() AND role = 'admin')
  );

CREATE POLICY "Admins can update pricing" ON public.property_pricing
  FOR UPDATE USING (
    EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = auth.uid() AND role = 'admin')
  );

CREATE POLICY "Admins can delete pricing" ON public.property_pricing
  FOR DELETE USING (
    EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = auth.uid() AND role = 'admin')
  );

-- Create trigger for automatic timestamp updates
CREATE TRIGGER update_property_pricing_updated_at
  BEFORE UPDATE ON public.property_pricing
  FOR EACH ROW
  EXECUTE FUNCTION public.update_updated_at_column();