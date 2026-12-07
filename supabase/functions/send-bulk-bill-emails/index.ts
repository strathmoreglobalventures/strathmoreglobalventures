// Queue-based, daily-quota-aware bulk bill email sender.
//
// Resend free tier allows 100 emails per day. This function:
//  - builds a send queue (bill_email_queue) for a billing month, optionally
//    filtered by estate or street;
//  - sends only as many emails as the day's remaining quota allows;
//  - leaves the rest queued so a "Continue sending" action or the daily cron
//    picks them up the next day;
//  - never sends the same customer the same month's bill email twice;
//  - logs every recipient (sent / not sent / failed) for the admin send log.

import { requireAdmin, isValidCronCall, isServiceRoleCall } from "../_shared/security.ts";
import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import { createClient, SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2";
import { Resend } from "https://esm.sh/resend@2.0.0";
import { recordEmailUsage } from "../_shared/email-quota.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-cron-secret, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
};

const STORAGE_BASE = "https://nllkahqtlghehndclpjw.supabase.co/storage/v1/object/public/email-assets";
const BATCH_SIZE = 5;
const BATCH_DELAY_MS = 500;
const DAILY_EMAIL_LIMIT = 100;
const DEV_TEST_CUSTOMER_UNIQUE_ID = 10113;
const PROCESSING_FEE = 200;

interface CustomerBill {
  id: string;
  billing_month: string;
  amount: number;
  status: string;
  paid_amount: number;
  due_date: string;
  customer_id: string;
}

const formatMonth = (d: string) => new Date(d).toLocaleDateString("en-NG", { year: "numeric", month: "long" });
const formatDate = (d: string) => new Date(d).toLocaleDateString("en-NG", { year: "numeric", month: "long", day: "numeric" });

function isDailyLimitError(message: string): boolean {
  const m = (message || "").toLowerCase();
  return (
    m.includes("daily") ||
    m.includes("quota") ||
    m.includes("rate_limit") ||
    m.includes("rate limit") ||
    m.includes("too many requests") ||
    m.includes("limit exceeded") ||
    m.includes("exceeded the")
  );
}

function buildEmailHtml(
  customer: any,
  currentCharge: number,
  totalArrears: number,
  totalWithFee: number,
  arrearsBills: CustomerBill[],
  billingDate: string,
  dueDate: string,
  customerAddress: string = "",
): string {
  let arrearsHtml = "";
  if (arrearsBills.length > 0) {
    arrearsHtml = `
      <div style="margin-top:16px;padding:14px;background-color:#fef2f2;border-radius:8px;border-left:4px solid #ef4444;">
        <h3 style="margin:0 0 8px;color:#dc2626;font-size:14px;">Outstanding Arrears: \u20a6${totalArrears.toLocaleString()}</h3>
        <p style="margin:0 0 8px;color:#7f1d1d;font-size:12px;">${arrearsBills.length} overdue bill(s).</p>
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;font-size:12px;">
          <tr style="background-color:#fee2e2;"><th style="padding:5px;text-align:left;">Month</th><th style="padding:5px;text-align:right;">Balance</th></tr>
          ${arrearsBills.map(b => `<tr><td style="padding:5px;border-bottom:1px solid #fecaca;">${formatMonth(b.billing_month)}</td><td style="padding:5px;border-bottom:1px solid #fecaca;text-align:right;">\u20a6${(Number(b.amount) - Number(b.paid_amount)).toLocaleString()}</td></tr>`).join("")}
        </table>
      </div>`;
  }

  let dvaHtml = "";
  if (customer.paystack_dva_account_number) {
    const baseName = (customer.paystack_dva_account_name || customer.full_name || "").toUpperCase();
    const dvaDisplayName = baseName.startsWith("STRATHMOREGLO/")
      ? baseName
      : `STRATHMOREGLO/${baseName.replace(/^STRATHMOREGLO\/?/i, "").trim()}`;
    dvaHtml = `
      <div style="margin-top:16px;padding:14px;background-color:#f0fdf4;border-radius:8px;border-left:4px solid #22c55e;">
        <h3 style="margin:0 0 8px;color:#166534;font-size:14px;">Dedicated Account</h3>
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="font-size:13px;">
          <tr><td style="padding:3px 0;color:#6b7280;">Bank:</td><td style="font-weight:bold;">${customer.paystack_dva_bank_name}</td></tr>
          <tr><td style="padding:3px 0;color:#6b7280;">Account No:</td><td style="font-weight:bold;font-family:monospace;font-size:16px;">${customer.paystack_dva_account_number}</td></tr>
          <tr><td style="padding:3px 0;color:#6b7280;">Account Name:</td><td style="font-weight:bold;">${dvaDisplayName}</td></tr>
        </table>
        <p style="margin:8px 0 0;font-size:11px;color:#15803d;">Transfers are <strong>automatically recorded</strong>.</p>
      </div>`;
  }

  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1.0"><meta http-equiv="X-UA-Compatible" content="IE=edge"><meta name="x-apple-disable-message-reformatting"><meta name="format-detection" content="telephone=no,address=no,email=no,date=no,url=no"><style>*{margin:0;padding:0}body,table,td,a{-webkit-text-size-adjust:100%;-ms-text-size-adjust:100%}@media only screen and (max-width:620px){.ec{width:100%!important}.pm{padding:16px!important}}</style></head>
  <body style="margin:0;padding:0;background-color:#f1f5f0;font-family:'Segoe UI',Roboto,'Helvetica Neue',Arial,sans-serif;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color:#f1f5f0;">
      <tr><td align="center" style="padding:24px 12px;">
        <table role="presentation" class="ec" width="580" cellpadding="0" cellspacing="0" style="max-width:580px;width:100%;border-collapse:collapse;">
          <tr><td style="background-color:#fff;padding:18px 20px;border-radius:12px 12px 0 0;text-align:center;">
            <table role="presentation" cellpadding="0" cellspacing="0" style="margin:0 auto;"><tr>
              <td style="padding:0 8px;" valign="middle"><img src="${STORAGE_BASE}/sgv-logo.jpg" alt="SGV" width="40" height="40" style="width:40px;height:40px;border-radius:50%;display:block;" /></td>
              <td style="padding:0 8px;" valign="middle"><img src="${STORAGE_BASE}/lawma-logo.png" alt="LAWMA" height="44" style="height:44px;width:auto;display:block;" /></td>
              <td style="padding:0 8px;" valign="middle"><img src="${STORAGE_BASE}/lagos-coat-of-arms.png" alt="Lagos State" height="44" style="height:44px;width:auto;display:block;" /></td>
            </tr></table>
          </td></tr>
          <tr><td style="background:linear-gradient(135deg,#16a34a,#15803d);padding:18px 24px;text-align:center;">
            <h1 style="margin:0;color:#fff;font-size:19px;">Waste Disposal Bill Statement</h1>
            <p style="margin:6px 0 0;color:rgba(255,255,255,0.85);font-size:12px;">Strathmore Global Ventures</p>
          </td></tr>
          <tr><td style="background-color:#fff;padding:22px 20px;" class="pm">
            <p style="margin:0 0 12px;font-size:14px;color:#374151;">Dear <strong>${customer.full_name}</strong>,</p>
            <p style="margin:0 0 6px;font-size:12px;color:#6b7280;">Customer ID: <strong>${customer.unique_id.toString().padStart(5, "0")}</strong></p>
            ${customerAddress ? `<p style="margin:0 0 16px;font-size:12px;color:#6b7280;">Address: <strong>${customerAddress}</strong></p>` : ""}

            <div style="background-color:#f8fafc;padding:14px;border-radius:8px;margin-bottom:14px;">
              <h2 style="margin:0 0 10px;color:#1f2937;font-size:15px;">Bill for ${formatMonth(billingDate)}</h2>
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;font-size:12px;">
                <tr style="background-color:#e5e7eb;"><th style="padding:8px;text-align:left;">Description</th><th style="padding:8px;text-align:right;">Amount</th></tr>
                <tr><td style="padding:8px;border-bottom:1px solid #e2e8f0;">Current Month</td><td style="padding:8px;border-bottom:1px solid #e2e8f0;text-align:right;font-weight:bold;">\u20a6${currentCharge.toLocaleString()}</td></tr>
                ${totalArrears > 0 ? `<tr><td style="padding:8px;border-bottom:1px solid #e2e8f0;color:#dc2626;">Net Arrears</td><td style="padding:8px;border-bottom:1px solid #e2e8f0;text-align:right;font-weight:bold;color:#dc2626;">\u20a6${totalArrears.toLocaleString()}</td></tr>` : ""}
                <tr><td style="padding:8px;border-bottom:1px solid #e2e8f0;color:#6b7280;font-size:11px;">Transaction Processing Fee</td><td style="padding:8px;border-bottom:1px solid #e2e8f0;text-align:right;font-size:11px;">\u20a6${PROCESSING_FEE.toLocaleString()}</td></tr>
              </table>
            </div>

            <div style="background-color:#fef3c7;padding:14px;border-radius:8px;text-align:center;margin-bottom:14px;">
              <p style="margin:0 0 3px;font-size:11px;color:#92400e;text-transform:uppercase;letter-spacing:0.5px;">Total Amount Due</p>
              <p style="margin:0;font-size:26px;font-weight:800;color:#b45309;">\u20a6${totalWithFee.toLocaleString()}</p>
              <p style="margin:4px 0 0;font-size:10px;color:#92400e;"><em>(Includes \u20a6${PROCESSING_FEE.toLocaleString()} transaction processing fee)</em></p>
              <p style="margin:6px 0 0;font-size:11px;color:#92400e;">Due: ${formatDate(dueDate)}</p>
            </div>

            <div style="background-color:#fef2f2;padding:10px 14px;border-radius:6px;text-align:center;margin-bottom:14px;">
              <p style="margin:0;font-size:12px;color:#dc2626;font-weight:600;">Please pay as soon as possible to avoid service disruption.</p>
            </div>

            ${arrearsHtml}
            ${dvaHtml}

            <div style="margin-top:16px;padding:14px;background-color:#eff6ff;border-radius:8px;border-left:4px solid #3b82f6;">
              <h3 style="margin:0 0 6px;color:#1e40af;font-size:14px;">Pay Online</h3>
              <p style="margin:0;font-size:12px;color:#374151;line-height:1.5;">Visit <a href="https://sgvnigeria.com" style="color:#1e40af;font-weight:bold;text-decoration:underline;">sgvnigeria.com</a> to pay, view history, download receipts &amp; statements.</p>
            </div>

            <p style="margin:14px 0 0;font-size:10px;color:#9ca3af;text-align:center;">Questions? Visit <a href="https://sgvnigeria.com" style="color:#9ca3af;text-decoration:underline;">sgvnigeria.com</a> or call 08060799568, 08023123672</p>
          </td></tr>
          <tr><td style="text-align:center;padding:14px;background-color:#fff;border-radius:0 0 12px 12px;border-top:1px solid #e5e7eb;">
            <img src="${STORAGE_BASE}/sgv-logo.jpg" alt="SGV" width="26" height="26" style="width:26px;height:26px;border-radius:50%;display:inline-block;" />
            <p style="margin:6px 0 0;font-size:11px;color:#6b7280;font-weight:600;">Strathmore Global Ventures</p>
            <p style="margin:4px 0 0;font-size:10px;color:#9ca3af;">&copy; ${new Date().getFullYear()} SGV &middot; In partnership with LAWMA</p>
          </td></tr>
        </table>
      </td></tr>
    </table>
  </body></html>`;
}

async function sleep(ms: number) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

/** Remaining emails allowed today under the provider daily limit. */
async function getRemainingQuota(supabase: SupabaseClient): Promise<number> {
  const today = new Date().toISOString().slice(0, 10);
  const { data } = await supabase
    .from("email_daily_usage")
    .select("emails_sent")
    .eq("usage_date", today)
    .maybeSingle();
  return Math.max(0, DAILY_EMAIL_LIMIT - (data?.emails_sent ?? 0));
}

async function getQuotaSummary(supabase: SupabaseClient) {
  const today = new Date().toISOString().slice(0, 10);
  const { data } = await supabase
    .from("email_daily_usage")
    .select("emails_sent")
    .eq("usage_date", today)
    .maybeSingle();
  const used = data?.emails_sent ?? 0;
  return { date: today, limit: DAILY_EMAIL_LIMIT, used, remaining: Math.max(0, DAILY_EMAIL_LIMIT - used) };
}

interface QueueRow {
  id: string;
  batch_id: string;
  customer_id: string;
  customer_name: string;
  customer_email: string | null;
  bill_reference: string;
  amount_due: number;
  billing_month: string;
}

/** Send as many queued rows as the remaining daily quota allows. */
async function processQueue(
  supabase: SupabaseClient,
  resend: Resend,
  rows: QueueRow[],
): Promise<{ sentCount: number; failedCount: number; stoppedReason: string | null; errors: string[] }> {
  let sentCount = 0;
  let failedCount = 0;
  let stoppedReason: string | null = null;
  const errors: string[] = [];
  let remaining = await getRemainingQuota(supabase);

  for (let i = 0; i < rows.length; i++) {
    if (remaining <= 0) {
      stoppedReason = "daily_limit";
      break;
    }

    const row = rows[i];
    if (!row.customer_email) {
      // No email on file: mark failed so it is visible in the log.
      await supabase.from("bill_email_queue").update({
        status: "failed",
        fail_reason: "No email address on file",
      }).eq("id", row.id);
      failedCount++;
      continue;
    }

    // Fetch bill + customer details fresh so amounts reflect any payments made
    // since the row was queued.
    const { data: customer, error: custErr } = await supabase
      .from("customers")
      .select("id, full_name, email, unique_id, paystack_dva_account_number, paystack_dva_bank_name, paystack_dva_account_name, housing_numbers!inner(number, streets!inner(name, estates!inner(name)))")
      .eq("id", row.customer_id)
      .single();

    if (custErr || !customer) {
      await supabase.from("bill_email_queue").update({
        status: "failed",
        fail_reason: "Customer record could not be loaded",
        attempts: 0,
      }).eq("id", row.id);
      failedCount++;
      continue;
    }

    const { data: customerBills, error: billsErr } = await supabase
      .from("customer_bills")
      .select("*")
      .eq("customer_id", row.customer_id)
      .order("billing_month", { ascending: true });

    if (billsErr || !customerBills) {
      await supabase.from("bill_email_queue").update({
        status: "queued",
        fail_reason: "Bill records could not be loaded - will retry tomorrow",
        attempts: 0,
        scheduled_date: new Date(Date.now() + 86400000).toISOString().slice(0, 10),
      }).eq("id", row.id);
      failedCount++;
      continue;
    }

    const currentBill = customerBills.find(b => b.billing_month === row.billing_month);
    const arrearsBills = customerBills.filter(b => b.billing_month < row.billing_month && b.status !== "paid");
    const totalArrears = arrearsBills.reduce((s, b) => s + (Number(b.amount) - Number(b.paid_amount)), 0);

    if (!currentBill || currentBill.status === "paid" || Number(currentBill.amount) - Number(currentBill.paid_amount) <= 0) {
      // Bill was settled after queueing: no longer needs an email.
      await supabase.from("bill_email_queue").update({
        status: "sent",
        fail_reason: "Not sent - bill already settled before send",
        sent_at: new Date().toISOString(),
      }).eq("id", row.id);
      continue;
    }

    const currentCharge = Number(currentBill.amount) - Number(currentBill.paid_amount);
    const totalWithFee = currentCharge + totalArrears + PROCESSING_FEE;

    const housing: any = (customer as any).housing_numbers;
    const streetObj: any = housing?.streets;
    const estateObj: any = streetObj?.estates;
    const customerAddress = housing
      ? `No ${housing.number}${streetObj?.name ? `, ${streetObj.name} street` : ""}${estateObj?.name ? `, ${estateObj.name} estate` : ""}`
      : "";

    const emailHtml = buildEmailHtml(
      customer,
      currentCharge,
      totalArrears,
      totalWithFee,
      arrearsBills,
      row.billing_month,
      currentBill.due_date,
      customerAddress,
    );

    try {
      const sendResult = await resend.emails.send({
        from: "SGV Waste Management <bills@sgvnigeria.online>",
        reply_to: "bills@sgvnigeria.online",
        to: [customer.email],
        subject: `Bill Statement - ${formatMonth(row.billing_month)} | SGV Waste Disposal`,
        html: emailHtml,
        headers: {
          "List-Unsubscribe": "<mailto:bills@sgvnigeria.online?subject=unsubscribe>",
          "X-Entity-Ref-ID": `bulk-bill-${customer.id}-${Date.now()}`,
        },
        tags: [{ name: "category", value: "bill-statement" }],
      });

      if (sendResult.error) {
        throw new Error(sendResult.error.message || JSON.stringify(sendResult.error));
      }

      const today = new Date().toISOString().slice(0, 10);
      await supabase.from("bill_email_queue").update({
        status: "sent",
        sent_at: new Date().toISOString(),
        scheduled_date: today,
        fail_reason: null,
      }).eq("id", row.id);

      await supabase.from("notification_logs").insert({
        customer_id: customer.id,
        channel: "email",
        status: "sent",
        message_content: `Bill statement for ${formatMonth(row.billing_month)} - Total due: \u20a6${totalWithFee.toLocaleString()}`,
        sent_at: new Date().toISOString(),
      });

      await recordEmailUsage(supabase);
      sentCount++;
      remaining--;
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : "Unknown error";
      if (isDailyLimitError(errMsg)) {
        // Daily provider quota reached: stop and leave the rest queued.
        stoppedReason = "daily_limit";
        break;
      }
      failedCount++;
      errors.push(`${customer.full_name}: ${errMsg}`);
      await supabase.from("bill_email_queue").update({
        status: "queued",
        fail_reason: errMsg,
        attempts: 0,
        scheduled_date: new Date(Date.now() + 86400000).toISOString().slice(0, 10),
      }).eq("id", row.id);
    }

    // Pace the sends to avoid per-second rate limits.
    if ((i + 1) % BATCH_SIZE === 0 && i + 1 < rows.length && remaining > 0) {
      await sleep(BATCH_DELAY_MS);
    }
  }

  return { sentCount, failedCount, stoppedReason, errors };
}

/** Mark batches with nothing left queued as complete. */
async function finalizeBatches(supabase: SupabaseClient, batchIds: string[]) {
  for (const batchId of batchIds) {
    const { count } = await supabase
      .from("bill_email_queue")
      .select("id", { count: "exact", head: true })
      .eq("batch_id", batchId)
      .eq("status", "queued");
    if (!count) {
      await supabase.from("bill_email_batches").update({ status: "complete" }).eq("id", batchId);
    }
  }
}

const handler = async (req: Request): Promise<Response> => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });

  try {
    const body = await req.json().catch(() => ({}));
    const isCron = body?.source === "cron" && (await isValidCronCall(req, "bill-email-queue"));

    let userId: string | null = null;
    if (!isCron) {
      const auth = await requireAdmin(req);
      if (auth.error) return auth.error;
      userId = auth.userId;
    }

    if (!isCron && !isServiceRoleCall(req)) {
      // The caller's identity is already verified; the request identity is used
      // for batch ownership records only.
    }

    const resendApiKey = Deno.env.get("RESEND_API_KEY");
    if (!resendApiKey) throw new Error("RESEND_API_KEY is not configured");
    const resend = new Resend(resendApiKey);
    const supabase = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);

    const mode = body?.batchId ? "continue" : body?.source === "cron" ? "cron" : "create";
    let batchIdsToProcess: string[] = [];

    if (mode === "create") {
      const billingMonth: string | undefined = body?.billingMonth;
      const estateId: string | undefined = body?.estateId || undefined;
      const streetId: string | undefined = body?.streetId || undefined;
      if (!billingMonth || !/^\d{4}-\d{2}$/.test(billingMonth)) {
        throw new Error("billingMonth must be in YYYY-MM format");
      }
      if (estateId && streetId) {
        // Validate the street belongs to the estate.
        const { data: street } = await supabase.from("streets").select("id, estate_id, name").eq("id", streetId).single();
        if (!street || street.estate_id !== estateId) throw new Error("Selected street does not belong to the selected estate");
      }

      const billingDate = `${billingMonth}-01`;
      const today = new Date().toISOString().slice(0, 10);

      // Resolve scope labels.
      let scope = "all";
      let estateName: string | null = null;
      let streetName: string | null = null;
      if (streetId) {
        scope = "street";
        const { data: s } = await supabase.from("streets").select("name, estate_id").eq("id", streetId).single();
        streetName = s?.name ?? null;
        if (s?.estate_id) {
          const { data: e } = await supabase.from("estates").select("name").eq("id", s.estate_id).single();
          estateName = e?.name ?? null;
        }
      } else if (estateId) {
        scope = "estate";
        const { data: e } = await supabase.from("estates").select("name").eq("id", estateId).single();
        estateName = e?.name ?? null;
      }

      // Fetch customers (with address chain) for the selected scope.
      let customersQuery = supabase
        .from("customers")
        .select("id, full_name, email, unique_id, housing_number_id, housing_numbers!inner(number, streets!inner(id, name, estates!inner(id, name)))");
      if (streetId) customersQuery = customersQuery.eq("housing_numbers.streets.id", streetId);
      else if (estateId) customersQuery = customersQuery.eq("housing_numbers.streets.estates.id", estateId);
      const { data: customers, error: custError } = await customersQuery;
      if (custError) throw custError;

      // Unpaid bills for the billing month.
      const { data: bills, error: billsError } = await supabase
        .from("customer_bills")
        .select("id, customer_id, billing_month, amount, status, paid_amount, due_date")
        .eq("billing_month", billingDate);
      if (billsError) throw billsError;
      const billsByCustomer = new Map<string, CustomerBill>();
      for (const b of (bills || []) as CustomerBill[]) billsByCustomer.set(b.customer_id, b);

      // Everyone who already received this month's bill email (queue history).
      const { data: sentRows } = await supabase
        .from("bill_email_queue")
        .select("customer_id")
        .eq("billing_month", billingDate)
        .eq("status", "sent");
      const alreadySent = new Set<string>((sentRows || []).map(r => r.customer_id));

      // Legacy sends (before the queue existed) recorded in notification logs.
      const nextMonth = new Date(billingDate);
      nextMonth.setMonth(nextMonth.getMonth() + 1);
      const { data: legacyLogs } = await supabase
        .from("notification_logs")
        .select("customer_id")
        .eq("channel", "email")
        .eq("status", "sent")
        .ilike("message_content", "Bill%")
        .gte("sent_at", billingDate)
        .lt("sent_at", nextMonth.toISOString());
      for (const log of legacyLogs || []) alreadySent.add(log.customer_id);

      // Build the queue.
      const queueRows: any[] = [];
      for (const customer of customers || []) {
        if (Number((customer as any).unique_id) === DEV_TEST_CUSTOMER_UNIQUE_ID) continue; // developer test account
        const bill = billsByCustomer.get(customer.id);
        if (!bill) continue;
        if (bill.status === "paid") continue;
        if (Number(bill.amount) - Number(bill.paid_amount) <= 0) continue;
        if (alreadySent.has(customer.id)) continue;
        if (!customer.email) {
          // Still queue so the send log shows why nothing was delivered.
          queueRows.push({
            billing_month: billingDate,
            customer_id: customer.id,
            customer_name: customer.full_name,
            customer_email: null,
            estate_name: (customer as any).housing_numbers?.streets?.estates?.name ?? null,
            street_name: (customer as any).housing_numbers?.streets?.name ?? null,
            house_number: (customer as any).housing_numbers?.number ?? null,
            bill_reference: `SGV-BILL-${billingMonth}-${String(customer.unique_id).padStart(5, "0")}`,
            amount_due: Number(bill.amount) - Number(bill.paid_amount),
            status: "queued",
            scheduled_date: today,
          });
          continue;
        }
        queueRows.push({
          billing_month: billingDate,
          customer_id: customer.id,
          customer_name: customer.full_name,
          customer_email: customer.email,
          estate_name: (customer as any).housing_numbers?.streets?.estates?.name ?? null,
          street_name: (customer as any).housing_numbers?.streets?.name ?? null,
          house_number: (customer as any).housing_numbers?.number ?? null,
          bill_reference: `SGV-BILL-${billingMonth}-${String(customer.unique_id).padStart(5, "0")}`,
          amount_due: Number(bill.amount) - Number(bill.paid_amount),
          status: "queued",
          scheduled_date: today,
        });
      }

      if (queueRows.length === 0) {
        const quota = await getQuotaSummary(supabase);
        return new Response(
          JSON.stringify({
            success: true,
            batchId: null,
            sentCount: 0,
            failedCount: 0,
            queuedRemaining: 0,
            alreadyEmailed: alreadySent.size,
            quota,
            stoppedReason: null,
            errors: [],
            message: "No eligible customers to email for this selection.",
          }),
          { status: 200, headers: { "Content-Type": "application/json", ...corsHeaders } },
        );
      }

      const { data: batch, error: batchError } = await supabase
        .from("bill_email_batches")
        .insert({
          billing_month: billingDate,
          scope,
          estate_id: estateId || null,
          street_id: streetId || null,
          estate_name: estateName,
          street_name: streetName,
          created_by: userId,
        })
        .select("id")
        .single();
      if (batchError || !batch) throw batchError || new Error("Failed to create batch");

      const withBatch = queueRows.map(r => ({ ...r, batch_id: batch.id }));
      const { error: insertError } = await supabase.from("bill_email_queue").insert(withBatch);
      if (insertError) throw insertError;

      batchIdsToProcess = [batch.id];
    } else if (mode === "continue") {
      const { data: batch } = await supabase
        .from("bill_email_batches")
        .select("id, status")
        .eq("id", body.batchId)
        .single();
      if (!batch) throw new Error("Batch not found");
      if (batch.status === "complete") {
        const quota = await getQuotaSummary(supabase);
        return new Response(
          JSON.stringify({ success: true, batchId: batch.id, sentCount: 0, failedCount: 0, queuedRemaining: 0, quota, stoppedReason: null, errors: [], message: "This batch is already complete." }),
          { status: 200, headers: { "Content-Type": "application/json", ...corsHeaders } },
        );
      }
      batchIdsToProcess = [batch.id];
    } else {
      // Cron: continue every active batch whose queued rows are due.
      const { data: activeBatches } = await supabase
        .from("bill_email_batches")
        .select("id")
        .eq("status", "active")
        .order("created_at", { ascending: true });
      batchIdsToProcess = (activeBatches || []).map(b => b.id);
    }

    // Collect queued rows due today (or earlier) across the batches.
    const today = new Date().toISOString().slice(0, 10);
    const rows: QueueRow[] = [];
    const touchedBatches = new Set<string>();
    for (const batchId of batchIdsToProcess) {
      const { data: pending, error: pendingError } = await supabase
        .from("bill_email_queue")
        .select("id, batch_id, customer_id, customer_name, customer_email, bill_reference, amount_due, billing_month")
        .eq("batch_id", batchId)
        .eq("status", "queued")
        .lte("scheduled_date", today)
        .order("created_at", { ascending: true });
      if (pendingError) throw pendingError;
      for (const r of pending || []) {
        rows.push(r as QueueRow);
        touchedBatches.add(batchId);
      }
    }

    const quotaBefore = await getQuotaSummary(supabase);
    let result = { sentCount: 0, failedCount: 0, stoppedReason: null as string | null, errors: [] as string[] };
    if (rows.length > 0) {
      result = await processQueue(supabase, resend, rows);
      await finalizeBatches(supabase, [...touchedBatches]);
    }

    // Count what is still queued for these batches.
    let queuedRemaining = 0;
    for (const batchId of batchIdsToProcess) {
      const { count } = await supabase
        .from("bill_email_queue")
        .select("id", { count: "exact", head: true })
        .eq("batch_id", batchId)
        .eq("status", "queued");
      queuedRemaining += count ?? 0;
    }

    const quota = await getQuotaSummary(supabase);

    console.log(`Bill email batch (${mode}): sent ${result.sentCount}, failed ${result.failedCount}, queued left ${queuedRemaining}, quota remaining ${quota.remaining}`);

    return new Response(
      JSON.stringify({
        success: true,
        batchId: mode === "create" ? batchIdsToProcess[0] : body?.batchId ?? null,
        sentCount: result.sentCount,
        failedCount: result.failedCount,
        queuedRemaining,
        quota,
        quotaBefore,
        stoppedReason: result.stoppedReason,
        errors: result.errors,
      }),
      { status: 200, headers: { "Content-Type": "application/json", ...corsHeaders } },
    );
  } catch (error) {
    console.error("Error in send-bulk-bill-emails:", error);
    return new Response(
      JSON.stringify({ error: error instanceof Error ? error.message : "Unknown error" }),
      { status: 400, headers: { "Content-Type": "application/json", ...corsHeaders } },
    );
  }
};

serve(handler);
