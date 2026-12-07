-- Create customer_bills table to track monthly bills and arrears
CREATE TABLE public.customer_bills (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  customer_id UUID NOT NULL REFERENCES public.customers(id) ON DELETE CASCADE,
  billing_month DATE NOT NULL, -- First day of the billing month
  amount NUMERIC NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'unpaid', -- 'unpaid', 'partial', 'paid'
  paid_amount NUMERIC NOT NULL DEFAULT 0,
  due_date DATE NOT NULL,
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  UNIQUE(customer_id, billing_month)
);

-- Enable Row Level Security
ALTER TABLE public.customer_bills ENABLE ROW LEVEL SECURITY;

-- RLS policies for customer_bills
CREATE POLICY "Admins can manage customer_bills" 
ON public.customer_bills 
FOR ALL 
USING (has_role(auth.uid(), 'admin'::app_role));

CREATE POLICY "Customers can view own bills" 
ON public.customer_bills 
FOR SELECT 
USING (customer_id IN (SELECT id FROM public.customers WHERE user_id = auth.uid()));

-- Create notification_logs table to track sent notifications
CREATE TABLE public.notification_logs (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  customer_id UUID NOT NULL REFERENCES public.customers(id) ON DELETE CASCADE,
  channel TEXT NOT NULL, -- 'whatsapp', 'email', 'sms'
  status TEXT NOT NULL DEFAULT 'pending', -- 'pending', 'sent', 'delivered', 'failed'
  message_content TEXT,
  sent_at TIMESTAMP WITH TIME ZONE DEFAULT now(),
  delivered_at TIMESTAMP WITH TIME ZONE,
  error_message TEXT,
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()
);

-- Enable RLS
ALTER TABLE public.notification_logs ENABLE ROW LEVEL SECURITY;

-- RLS policies
CREATE POLICY "Admins can manage notification_logs" 
ON public.notification_logs 
FOR ALL 
USING (has_role(auth.uid(), 'admin'::app_role));

-- Add trigger for updated_at on customer_bills
CREATE TRIGGER update_customer_bills_updated_at
BEFORE UPDATE ON public.customer_bills
FOR EACH ROW
EXECUTE FUNCTION public.update_updated_at_column();