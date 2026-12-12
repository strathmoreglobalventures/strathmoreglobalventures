// Shared helper for tracking and enforcing Resend's daily email quota (100 emails/day).
import { SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2";

export const DAILY_EMAIL_LIMIT = 100;

export interface QuotaSummary {
  date: string;
  limit: number;
  used: number;
  remaining: number;
}

export function getTodayDateString(): string {
  return new Date().toISOString().slice(0, 10);
}

export async function getQuotaSummary(supabase: SupabaseClient): Promise<QuotaSummary> {
  const today = getTodayDateString();
  const { data } = await supabase
    .from("email_daily_usage")
    .select("emails_sent")
    .eq("usage_date", today)
    .maybeSingle();

  const used = Number(data?.emails_sent ?? 0);
  const remaining = Math.max(0, DAILY_EMAIL_LIMIT - used);
  return { date: today, limit: DAILY_EMAIL_LIMIT, used, remaining };
}

export async function getRemainingQuota(supabase: SupabaseClient): Promise<number> {
  const summary = await getQuotaSummary(supabase);
  return summary.remaining;
}

export async function canSendEmail(supabase: SupabaseClient, count = 1): Promise<boolean> {
  const remaining = await getRemainingQuota(supabase);
  return remaining >= count;
}

export async function recordEmailUsage(supabase: SupabaseClient, count = 1): Promise<void> {
  const today = getTodayDateString();
  const { data: existing } = await supabase
    .from("email_daily_usage")
    .select("emails_sent")
    .eq("usage_date", today)
    .maybeSingle();

  const currentCount = Number(existing?.emails_sent ?? 0);

  await supabase
    .from("email_daily_usage")
    .upsert(
      {
        usage_date: today,
        emails_sent: currentCount + count,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "usage_date" }
    );
}
