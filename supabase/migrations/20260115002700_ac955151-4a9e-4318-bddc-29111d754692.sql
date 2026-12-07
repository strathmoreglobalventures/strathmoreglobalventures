
-- Create estates table
CREATE TABLE public.estates (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  name TEXT NOT NULL UNIQUE,
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()
);

-- Create streets table
CREATE TABLE public.streets (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  name TEXT NOT NULL,
  estate_id UUID NOT NULL REFERENCES public.estates(id) ON DELETE CASCADE,
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  UNIQUE(name, estate_id)
);

-- Create housing_numbers table
CREATE TABLE public.housing_numbers (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  number TEXT NOT NULL,
  street_id UUID NOT NULL REFERENCES public.streets(id) ON DELETE CASCADE,
  housing_type TEXT NOT NULL CHECK (housing_type IN ('residential', 'commercial', 'institutional')),
  housing_subtype TEXT NOT NULL,
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  UNIQUE(number, street_id)
);

-- Create customer_id_sequence for unique ID generation starting from 10010
CREATE SEQUENCE IF NOT EXISTS customer_unique_id_seq START WITH 10010;

-- Create customers table with unique ID
CREATE TABLE public.customers (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  unique_id INTEGER NOT NULL DEFAULT nextval('customer_unique_id_seq') UNIQUE,
  full_name TEXT NOT NULL,
  email TEXT,
  whatsapp_number TEXT,
  mobile_number TEXT,
  housing_number_id UUID NOT NULL REFERENCES public.housing_numbers(id) ON DELETE CASCADE,
  user_id UUID REFERENCES auth.users(id),
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()
);

-- Enable RLS on all tables
ALTER TABLE public.estates ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.streets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.housing_numbers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.customers ENABLE ROW LEVEL SECURITY;

-- RLS policies for estates (admin only for write, public read)
CREATE POLICY "Admins can manage estates" ON public.estates
  FOR ALL USING (public.has_role(auth.uid(), 'admin'));

CREATE POLICY "Everyone can view estates" ON public.estates
  FOR SELECT USING (true);

-- RLS policies for streets
CREATE POLICY "Admins can manage streets" ON public.streets
  FOR ALL USING (public.has_role(auth.uid(), 'admin'));

CREATE POLICY "Everyone can view streets" ON public.streets
  FOR SELECT USING (true);

-- RLS policies for housing_numbers
CREATE POLICY "Admins can manage housing_numbers" ON public.housing_numbers
  FOR ALL USING (public.has_role(auth.uid(), 'admin'));

CREATE POLICY "Everyone can view housing_numbers" ON public.housing_numbers
  FOR SELECT USING (true);

-- RLS policies for customers
CREATE POLICY "Admins can manage customers" ON public.customers
  FOR ALL USING (public.has_role(auth.uid(), 'admin'));

CREATE POLICY "Customers can view own data" ON public.customers
  FOR SELECT USING (auth.uid() = user_id);

-- Create updated_at triggers
CREATE TRIGGER update_estates_updated_at
  BEFORE UPDATE ON public.estates
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

CREATE TRIGGER update_streets_updated_at
  BEFORE UPDATE ON public.streets
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

CREATE TRIGGER update_housing_numbers_updated_at
  BEFORE UPDATE ON public.housing_numbers
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

CREATE TRIGGER update_customers_updated_at
  BEFORE UPDATE ON public.customers
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
