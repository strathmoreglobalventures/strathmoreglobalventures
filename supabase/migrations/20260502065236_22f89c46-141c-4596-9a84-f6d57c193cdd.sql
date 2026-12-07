REVOKE EXECUTE ON FUNCTION public.apply_credit_balance_to_outstanding(uuid) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.sweep_all_credit_balances_to_arrears() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.trg_auto_apply_credit_balance() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.sweep_all_credit_balances_to_arrears() TO service_role;
GRANT EXECUTE ON FUNCTION public.apply_credit_balance_to_outstanding(uuid) TO service_role;