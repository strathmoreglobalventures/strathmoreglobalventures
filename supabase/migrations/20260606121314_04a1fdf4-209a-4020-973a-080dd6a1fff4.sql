-- Revoke public/anon EXECUTE on internal trigger & admin helper functions.
-- Has_role / is_admin_or_super_admin remain callable by authenticated users via RLS.
DO $$
DECLARE
  fn text;
BEGIN
  FOR fn IN SELECT unnest(ARRAY[
    'public.protect_customer_financial_fields()',
    'public.archive_deleted_customer_payments()',
    'public.trg_auto_apply_credit_balance()',
    'public.log_customer_profile_edits()',
    'public.handle_new_user()',
    'public.update_updated_at_column()',
    'public.protect_notification_log_fields()',
    'public.sweep_all_credit_balances_to_arrears()',
    'public.apply_credit_balance_to_outstanding(uuid)',
    'public.extract_raw_paystack_ref(text)'
  ])
  LOOP
    BEGIN
      EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon', fn);
    EXCEPTION WHEN OTHERS THEN
      -- ignore if function signature mismatch
      NULL;
    END;
  END LOOP;
END $$;

-- Ensure get_customer_space_pricing is only callable by authenticated users
REVOKE ALL ON FUNCTION public.get_customer_space_pricing() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_customer_space_pricing() TO authenticated;