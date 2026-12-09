import { SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2";

/**
 * Resend free tier daily sending limit.
 */
export const DAILY_EMAIL_LIMIT = 100;

export interface QuotaSummary {
  date: string;
  limit: number;
  used: number;
  remaining: number;
}

/**
 * Returns today's date in YYYY-MM-DD format (UTC).
 */
export function getTodayDateString(): string {
  return new Date().toISOString().slice(0, 10);
}

/**
 * Fetches the daily quota summary (limit, used, remaining) for today.
 */
export async function getQuotaSummary(supabase: SupabaseClient): Promise<QuotaSummary> {
  const today = getTodayDateString();
  const { data, error } = await supabase
    .from("email_daily_usage")
    .select("emails_sent")
    .eq("usage_date", today)
    .maybeSingle();

  if (error) {
    console.error("Error fetching email daily usage:", error);
  }

  const used = data?.emails_sent ?? 0;
  return {
    date: today,
    limit: DAILY_EMAIL_LIMIT,
    used,
    remaining: Math.max(0, DAILY_EMAIL_LIMIT - used),
  };
}

/**
 * Returns the number of emails still permitted to be sent today.
 */
export async function getRemainingQuota(supabase: SupabaseClient): Promise<number> {
  const summary = await getQuotaSummary(supabase);
  return summary.remaining;
}

/**
 * Checks if the system has enough quota remaining to send the requested number of emails.
 */
export async function canSendEmail(supabase: SupabaseClient, count = 1): Promise<boolean> {
  const remaining = await getRemainingQuota(supabase);
  return remaining >= count;
}

/**
 * Atomically increments the recorded email count for today in public.email_daily_usage.
 * Safely upserts today's row if it does not yet exist.
 *
 * @param supabase Authenticated or service-role Supabase client
 * @param count Number of sent emails to record (default: 1)
 */
export async function recordEmailUsage(
  supabase: SupabaseClient,
  count = 1
): Promise<{ success: boolean; used: number; remaining: number }> {
  const today = getTodayDateString();

  // 1. Fetch current usage for today
  const { data: existing, error: fetchError } = await supabase
    .from("email_daily_usage")
    .select("emails_sent")
    .eq("usage_date", today)
    .maybeSingle();

  if (fetchError) {
    console.error("Error checking current email usage count:", fetchError);
  }

  const currentCount = existing?.emails_sent ?? 0;
  const newCount = currentCount + count;

  // 2. Upsert the updated total for today
  const { error: upsertError } = await supabase
    .from("email_daily_usage")
    .upsert(
      {
        usage_date: today,
        emails_sent: newCount,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "usage_date" }
    );

  if (upsertError) {
    console.error("Failed to record email usage:", upsertError);
    throw upsertError;
  }

  return {
    success: true,
    used: newCount,
    remaining: Math.max(0, DAILY_EMAIL_LIMIT - newCount),
  };
}
￼Enter
