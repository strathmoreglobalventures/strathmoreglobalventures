// Developer test account — must be excluded from all real reports/analytics.
// This account is used only for QA and receipt generation testing.
export const DEV_TEST_CUSTOMER_UNIQUE_ID = 10113;

export const isDevTestCustomer = (c: { unique_id?: number | null } | null | undefined): boolean =>
  !!c && Number(c.unique_id) === DEV_TEST_CUSTOMER_UNIQUE_ID;
