-- Add advance payment columns to customers table
ALTER TABLE customers
ADD COLUMN advance_balance numeric DEFAULT 0 NOT NULL,
ADD COLUMN advance_months_covered jsonb DEFAULT '[]'::jsonb;

COMMENT ON COLUMN customers.advance_balance IS 'Remaining advance payment balance in Naira';
COMMENT ON COLUMN customers.advance_months_covered IS 'Array of month strings (YYYY-MM) covered by advance payment';

-- Create advance_payment_transactions table to track all advance payment activity
CREATE TABLE IF NOT EXISTS advance_payment_transactions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id uuid NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
  transaction_type text NOT NULL CHECK (transaction_type IN ('deposit', 'deduction', 'refund')),
  amount numeric NOT NULL,
  balance_before numeric NOT NULL,
  balance_after numeric NOT NULL,
  billing_month date NULL,
  months_covered jsonb NULL,
  payment_request_id uuid NULL REFERENCES payment_requests(id),
  notes text NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX idx_advance_payment_customer ON advance_payment_transactions(customer_id);
CREATE INDEX idx_advance_payment_type ON advance_payment_transactions(transaction_type);

-- Enable RLS
ALTER TABLE advance_payment_transactions ENABLE ROW LEVEL SECURITY;

-- RLS Policies
CREATE POLICY "Admins can manage advance payment transactions"
ON advance_payment_transactions
FOR ALL
TO authenticated
USING (has_role(auth.uid(), 'admin'::app_role));

CREATE POLICY "Customers can view own advance payment transactions"
ON advance_payment_transactions
FOR SELECT
TO authenticated
USING (customer_id IN (SELECT id FROM customers WHERE user_id = auth.uid()));