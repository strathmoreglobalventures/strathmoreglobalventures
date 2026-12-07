
-- 1. admin_activity_logs
CREATE TABLE public.admin_activity_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  admin_id uuid REFERENCES auth.users(id) ON DELETE CASCADE NOT NULL,
  action_type text NOT NULL,
  module text NOT NULL,
  record_id uuid,
  record_table text,
  before_state jsonb,
  after_state jsonb,
  description text NOT NULL,
  ip_address text,
  device_info jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.admin_activity_logs ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Super admins can insert activity logs"
  ON public.admin_activity_logs FOR INSERT
  TO authenticated
  WITH CHECK (public.has_role(auth.uid(), 'super_admin'::app_role));

CREATE POLICY "Super admins can select activity logs"
  ON public.admin_activity_logs FOR SELECT
  TO authenticated
  USING (public.has_role(auth.uid(), 'super_admin'::app_role));

-- 2. admin_sessions
CREATE TABLE public.admin_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  admin_id uuid REFERENCES auth.users(id) ON DELETE CASCADE NOT NULL,
  login_at timestamptz NOT NULL DEFAULT now(),
  logout_at timestamptz,
  ip_address text,
  city text,
  region text,
  country text,
  latitude float,
  longitude float,
  device_type text,
  browser text,
  os text,
  user_agent text,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.admin_sessions ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Super admins can select admin sessions"
  ON public.admin_sessions FOR SELECT
  TO authenticated
  USING (public.has_role(auth.uid(), 'super_admin'::app_role));

CREATE POLICY "Super admins can insert admin sessions"
  ON public.admin_sessions FOR INSERT
  TO authenticated
  WITH CHECK (public.has_role(auth.uid(), 'super_admin'::app_role));

-- 3. payment_notifications
CREATE TABLE public.payment_notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  payment_id uuid,
  customer_id uuid,
  customer_name text,
  estate_name text,
  street_name text,
  amount_paid numeric NOT NULL,
  transaction_fee numeric NOT NULL DEFAULT 0,
  payment_channel text NOT NULL,
  payment_ref text,
  is_read boolean NOT NULL DEFAULT false,
  paid_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.payment_notifications ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Super admins can select payment notifications"
  ON public.payment_notifications FOR SELECT
  TO authenticated
  USING (public.has_role(auth.uid(), 'super_admin'::app_role));

CREATE POLICY "Super admins can update payment notifications"
  ON public.payment_notifications FOR UPDATE
  TO authenticated
  USING (public.has_role(auth.uid(), 'super_admin'::app_role))
  WITH CHECK (public.has_role(auth.uid(), 'super_admin'::app_role));

-- 4. Add missing columns to existing bill_generation_runs
ALTER TABLE public.bill_generation_runs
  ADD COLUMN IF NOT EXISTS admin_id uuid,
  ADD COLUMN IF NOT EXISTS estate_id uuid,
  ADD COLUMN IF NOT EXISTS whatsapp_sent integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS whatsapp_failed integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS status text NOT NULL DEFAULT 'completed',
  ADD COLUMN IF NOT EXISTS notes text;

-- Rename existing columns to match new schema if they exist
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'bill_generation_runs' AND column_name = 'emails_sent') THEN
    ALTER TABLE public.bill_generation_runs RENAME COLUMN emails_sent TO email_sent;
  END IF;
  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'bill_generation_runs' AND column_name = 'emails_failed') THEN
    ALTER TABLE public.bill_generation_runs RENAME COLUMN emails_failed TO email_failed;
  END IF;
END $$;

-- 5. admin_messages
CREATE TABLE public.admin_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  sender_role text NOT NULL,
  sender_name text NOT NULL,
  message_body text NOT NULL,
  is_read boolean NOT NULL DEFAULT false,
  reply_to uuid REFERENCES public.admin_messages(id),
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.admin_messages ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Super admins have full access to admin messages"
  ON public.admin_messages FOR ALL
  TO authenticated
  USING (public.has_role(auth.uid(), 'super_admin'::app_role))
  WITH CHECK (public.has_role(auth.uid(), 'super_admin'::app_role));

-- 6. debt_snapshots
CREATE TABLE public.debt_snapshots (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id uuid REFERENCES public.customers(id) ON DELETE CASCADE NOT NULL,
  estate_id uuid REFERENCES public.estates(id) ON DELETE CASCADE NOT NULL,
  street_id uuid REFERENCES public.streets(id) ON DELETE CASCADE NOT NULL,
  snapshot_month date NOT NULL,
  outstanding_debt numeric NOT NULL DEFAULT 0,
  arrears_amount numeric NOT NULL DEFAULT 0,
  credit_balance numeric NOT NULL DEFAULT 0,
  captured_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.debt_snapshots ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Super admins can select debt snapshots"
  ON public.debt_snapshots FOR SELECT
  TO authenticated
  USING (public.has_role(auth.uid(), 'super_admin'::app_role));

CREATE POLICY "Super admins can insert debt snapshots"
  ON public.debt_snapshots FOR INSERT
  TO authenticated
  WITH CHECK (public.has_role(auth.uid(), 'super_admin'::app_role));
