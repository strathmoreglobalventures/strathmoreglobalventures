export interface CustomerOnboardingStatus {
  id?: string;
  created_at?: string;
  updated_at?: string;
  identity_verified_at: string | null;
  password_set_at: string | null;
  user_id: string | null;
}

export const hasCompletedCustomerOnboarding = (customer: CustomerOnboardingStatus | null | undefined) => {
  if (!customer) return false;
  return Boolean(customer.identity_verified_at && customer.password_set_at);
};

export const getCustomerNextAuthStep = (customer: CustomerOnboardingStatus | null | undefined) => {
  if (!customer?.identity_verified_at) return 'verify_identity';
  if (!customer?.password_set_at) return 'create_password';
  if (customer.user_id) return 'enter_password';
  return 'verify_identity';
};

const getSortableTimestamp = (value?: string | null) => {
  if (!value) return 0;
  const timestamp = new Date(value).getTime();
  return Number.isNaN(timestamp) ? 0 : timestamp;
};

export const selectBestLinkedCustomerRecord = <T extends CustomerOnboardingStatus>(customers: T[] | null | undefined) => {
  if (!customers?.length) return null;

  return [...customers].sort((a, b) => {
    const onboardingScoreA = Number(hasCompletedCustomerOnboarding(a));
    const onboardingScoreB = Number(hasCompletedCustomerOnboarding(b));
    if (onboardingScoreA !== onboardingScoreB) return onboardingScoreB - onboardingScoreA;

    const passwordScoreA = Number(Boolean(a.password_set_at));
    const passwordScoreB = Number(Boolean(b.password_set_at));
    if (passwordScoreA !== passwordScoreB) return passwordScoreB - passwordScoreA;

    const verificationScoreA = Number(Boolean(a.identity_verified_at));
    const verificationScoreB = Number(Boolean(b.identity_verified_at));
    if (verificationScoreA !== verificationScoreB) return verificationScoreB - verificationScoreA;

    const updatedDiff = getSortableTimestamp(b.updated_at) - getSortableTimestamp(a.updated_at);
    if (updatedDiff !== 0) return updatedDiff;

    const createdDiff = getSortableTimestamp(b.created_at) - getSortableTimestamp(a.created_at);
    if (createdDiff !== 0) return createdDiff;

    return String(b.id ?? '').localeCompare(String(a.id ?? ''));
  })[0];
};
