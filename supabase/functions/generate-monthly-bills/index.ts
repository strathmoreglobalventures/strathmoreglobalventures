import { requireAdmin } from "../_shared/security.ts";
import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { Resend } from "https://esm.sh/resend@2.0.0";
import { format } from "https://esm.sh/date-fns@3.6.0";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
};

interface PropertyPricing {
  housing_type: string;
  housing_subtype: string;
  price: number;
}

interface PropertySpace {
  category: string;
  property_type: string;
  units_occupied: number;
  custom_price?: number | null;
}

interface Customer {
  id: string;
  full_name: string;
  email: string | null;
  housing_number_id: string;
  unique_id: number;
  whatsapp_number: string | null;
  property_spaces: PropertySpace[] | null;
  pre_onboarding_paid_months: string[] | null;
}
const STORAGE_BASE = "https://nllkahqtlghehndclpjw.supabase.co/storage/v1/object/public/email-assets";

async function sendCreditDeductionEmail(
  resend: InstanceType<typeof Resend>,
  customer: Customer,
  billingMonth: string,
  creditDeduction: number,
  billAmount: number,
  newCreditBalance: number,
  fullyPaid: boolean,
) {
  if (!customer.email) return;
  try {
    const monthLabel = new Date(`${billingMonth}-01`).toLocaleDateString('en-NG', { year: 'numeric', month: 'long' });
    const remaining = fullyPaid ? 0 : billAmount - creditDeduction;

    const html = `<!DOCTYPE html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1.0"></head>
<body style="margin:0;padding:0;background:#f1f5f0;font-family:'Segoe UI',Roboto,Arial,sans-serif;">
<table width="100%" cellpadding="0" cellspacing="0" style="background:#f1f5f0;"><tr><td align="center" style="padding:24px 12px;">
<table width="580" cellpadding="0" cellspacing="0" style="max-width:580px;width:100%;border-collapse:collapse;">
<tr><td style="background:#fff;padding:20px 24px;border-radius:12px 12px 0 0;text-align:center;">
  <table cellpadding="0" cellspacing="0" style="margin:0 auto;"><tr>
    <td style="padding:0 10px;" valign="middle"><img src="${STORAGE_BASE}/sgv-logo.jpg" alt="SGV" width="44" height="44" style="width:44px;height:44px;border-radius:50%;display:block;"/></td>
    <td style="padding:0 10px;" valign="middle"><img src="${STORAGE_BASE}/lawma-logo.png" alt="LAWMA" height="48" style="height:48px;width:auto;display:block;"/></td>
    <td style="padding:0 10px;" valign="middle"><img src="${STORAGE_BASE}/lagos-coat-of-arms.png" alt="Lagos" height="48" style="height:48px;width:auto;display:block;"/></td>
  </tr></table>
</td></tr>
<tr><td style="background:#fff;padding:24px;">
  <div style="background:linear-gradient(135deg,#f0fdf4,#dcfce7);border-radius:12px;padding:20px;border-left:4px solid #16a34a;margin-bottom:20px;">
    <h2 style="margin:0 0 8px;color:#166534;font-size:18px;">Credit Balance Applied</h2>
    <p style="margin:0;color:#15803d;font-size:14px;">Your credit balance was automatically applied to your ${monthLabel} bill.</p>
  </div>
  <table width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;font-size:14px;">
    <tr><td style="padding:10px 0;border-bottom:1px solid #e5e7eb;color:#6b7280;">Customer ID</td><td style="padding:10px 0;border-bottom:1px solid #e5e7eb;text-align:right;font-weight:600;">${customer.unique_id.toString().padStart(5,'0')}</td></tr>
    <tr><td style="padding:10px 0;border-bottom:1px solid #e5e7eb;color:#6b7280;">Billing Month</td><td style="padding:10px 0;border-bottom:1px solid #e5e7eb;text-align:right;font-weight:600;">${monthLabel}</td></tr>
    <tr><td style="padding:10px 0;border-bottom:1px solid #e5e7eb;color:#6b7280;">Bill Amount</td><td style="padding:10px 0;border-bottom:1px solid #e5e7eb;text-align:right;font-weight:600;">₦${billAmount.toLocaleString()}</td></tr>
    <tr><td style="padding:10px 0;border-bottom:1px solid #e5e7eb;color:#16a34a;font-weight:600;">Credit Applied</td><td style="padding:10px 0;border-bottom:1px solid #e5e7eb;text-align:right;font-weight:700;color:#16a34a;">-₦${creditDeduction.toLocaleString()}</td></tr>
    ${fullyPaid ? `<tr><td style="padding:10px 0;border-bottom:1px solid #e5e7eb;color:#166534;font-weight:600;">Status</td><td style="padding:10px 0;border-bottom:1px solid #e5e7eb;text-align:right;font-weight:700;color:#16a34a;">Fully Paid</td></tr>` : `<tr><td style="padding:10px 0;border-bottom:1px solid #e5e7eb;color:#dc2626;font-weight:600;">Remaining Due</td><td style="padding:10px 0;border-bottom:1px solid #e5e7eb;text-align:right;font-weight:700;color:#dc2626;">₦${remaining.toLocaleString()}</td></tr>`}
    <tr><td style="padding:10px 0;color:#6b7280;">Credit Balance Remaining</td><td style="padding:10px 0;text-align:right;font-weight:700;color:${newCreditBalance > 0 ? '#16a34a' : '#6b7280'};">₦${newCreditBalance.toLocaleString()}</td></tr>
  </table>
  ${!fullyPaid ? `<p style="margin:16px 0 0;padding:12px;background:#fef3c7;border-radius:8px;font-size:13px;color:#92400e;">Your credit balance partially covered this bill. Please pay the remaining ₦${remaining.toLocaleString()} to avoid service interruption.</p>` : `<p style="margin:16px 0 0;padding:12px;background:#f0fdf4;border-radius:8px;font-size:13px;color:#166534;">Your credit balance fully covered this month's bill. No action needed.</p>`}
</td></tr>
<tr><td style="text-align:center;padding:20px 24px;background:#fff;border-radius:0 0 12px 12px;border-top:1px solid #e5e7eb;">
  <p style="margin:0;font-size:12px;color:#6b7280;font-weight:600;">Strathmore Global Ventures</p>
  <p style="margin:4px 0 0;font-size:10px;color:#b0b5bc;">&copy; ${new Date().getFullYear()} SGV &middot; In partnership with LAWMA</p>
</td></tr>
</table></td></tr></table>
</body></html>`;

    await resend.emails.send({
      from: 'SGV Waste Management <bills@sgvnigeria.online>',
      to: [customer.email],
      subject: fullyPaid
        ? `Credit Balance Applied — ${monthLabel} Bill Fully Paid`
        : `Credit Applied — ${monthLabel} Bill Partially Covered`,
      html,
    });
    console.log(`Credit deduction email sent to ${customer.email}`);
  } catch (err) {
    console.error(`Failed to send credit deduction email for customer ${customer.unique_id}`);
  }
}

async function logCreditNotification(
  supabase: any,
  customerId: string,
  billingMonth: string,
  creditDeduction: number,
  fullyPaid: boolean,
) {
  try {
    const monthLabel = new Date(`${billingMonth}-01`).toLocaleDateString('en-NG', { year: 'numeric', month: 'long' });
    await supabase.from('notification_logs').insert({
      customer_id: customerId,
      channel: 'email',
      status: 'sent',
      sent_at: new Date().toISOString(),
      message_content: fullyPaid
        ? `Credit balance of ₦${creditDeduction.toLocaleString()} was applied to fully cover your ${monthLabel} bill.`
        : `Credit balance of ₦${creditDeduction.toLocaleString()} was partially applied to your ${monthLabel} bill.`,
    });
  } catch (err) {
    console.error('Failed to log credit notification:', err);
  }
}

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  const auth = await requireAdmin(req);
  if (auth.error) return auth.error;

  try {
    const { billingMonth, force } = await req.json();

    if (!billingMonth || !/^\d{4}-\d{2}$/.test(billingMonth)) {
      throw new Error("billingMonth is required (format: YYYY-MM)");
    }

    if (billingMonth < "2026-02") {
      throw new Error("Billing is only supported from February 2026 onwards");
    }

    const now = new Date();
    const currentYearMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;

    const isPastMonth = billingMonth < currentYearMonth;
    console.log("Generating bills for month:", billingMonth, isPastMonth ? "(past month)" : billingMonth > currentYearMonth ? "(future month)" : "(current month)");

    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const supabaseServiceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const supabase = createClient(supabaseUrl, supabaseServiceKey);

    // Initialize Resend for credit deduction notifications
    const resendApiKey = Deno.env.get("RESEND_API_KEY");
    const resend = resendApiKey ? new Resend(resendApiKey) : null;

    // Get pricing data
    const { data: pricingData, error: pricingError } = await supabase
      .from("property_pricing")
      .select("*");

    if (pricingError) throw pricingError;
    if (!pricingData || pricingData.length === 0) {
      throw new Error("No pricing configured. Please add pricing first.");
    }

    const pricing = pricingData as PropertyPricing[];

    // Build pricing lookup map: "type|subtype" -> price
    const pricingMap = new Map<string, number>();
    for (const p of pricing) {
      pricingMap.set(`${p.housing_type}|${p.housing_subtype}`, p.price);
    }

    // Get all customers with their property spaces
    const { data: customers, error: customersError } = await supabase
      .from("customers")
      .select("id, full_name, email, housing_number_id, unique_id, whatsapp_number, property_spaces, pre_onboarding_paid_months");

    if (customersError) throw customersError;
    if (!customers || customers.length === 0) {
      throw new Error("No customers found in the system.");
    }

    const billingDate = `${billingMonth}-01`;
    const dueDate = `${billingMonth}-15`;

    // Idempotency: only short-circuit when a FULL run already exists for this month.
    if (!force) {
      const { data: existing, error: existingError } = await supabase
        .from("customer_bills")
        .select("id, amount, paid_amount, status, customer_id")
        .eq("billing_month", billingDate);

      if (existingError) throw existingError;

      if (existing && existing.length >= customers.length) {
        const existingTotal = existing.reduce((sum: number, b: any) => sum + Number(b.amount || 0), 0);
        console.log(`Bills already fully generated for ${billingMonth} (${existing.length}/${customers.length}). Returning existing.`);
        return new Response(
          JSON.stringify({
            success: true,
            alreadyGenerated: true,
            existingBills: existing.length,
            billsCreated: 0,
            billsUpdated: 0,
            billsSkipped: existing.length,
            totalAmount: existingTotal,
            totalCustomers: customers.length,
            processedCustomers: 0,
            bills: existing,
          }),
          { headers: { ...corsHeaders, "Content-Type": "application/json" }, status: 200 }
        );
      }

      if (existing && existing.length > 0) {
        console.log(`Partial bills exist for ${billingMonth} (${existing.length}/${customers.length}) — continuing run.`);
      }
    }

    let billsCreated = 0;
    let billsUpdated = 0;
    let billsSkipped = 0;
    let totalAmount = 0;
    const errors: string[] = [];
    const missingPricing: string[] = [];

    type CustomerResult = {
      created?: boolean;
      updated?: boolean;
      skipped?: boolean;
      amount?: number;
      error?: string;
    };

    const processCustomer = async (customer: Customer): Promise<CustomerResult> => {
      try {
        let spaces = customer.property_spaces;
        if (typeof spaces === 'string') {
          try { spaces = JSON.parse(spaces as any); } catch { spaces = []; }
        }
        if (!Array.isArray(spaces) || spaces.length === 0) {
          return { skipped: true, error: `${customer.full_name} (ID: ${customer.unique_id}): No property spaces configured.` };
        }

        const preOnboardingMonths = customer.pre_onboarding_paid_months || [];
        if (preOnboardingMonths.includes(billingMonth)) {
          const { data: existingPreBill } = await supabase
            .from("customer_bills")
            .select("id")
            .eq("customer_id", customer.id)
            .eq("billing_month", billingDate)
            .maybeSingle();

          if (existingPreBill) {
            await supabase.from("customer_bills").delete().eq("id", existingPreBill.id);
          }
          return { skipped: true };
        }

        let amount = 0;
        let hasUnpricedSpace = false;

        for (const space of spaces) {
          const units = space.units_occupied || 1;
          if (space.custom_price != null && Number(space.custom_price) > 0) {
            amount += Number(space.custom_price) * units;
            continue;
          }
          const categoryMap: Record<string, string> = {
            'Residential': 'residential',
            'Commercial': 'commercial',
            'Institutional': 'institutional',
          };
          const housingType = categoryMap[space.category] || space.category?.toLowerCase();
          const pricePerUnit = pricingMap.get(`${housingType}|${space.property_type}`);
          if (pricePerUnit === undefined) {
            hasUnpricedSpace = true;
            missingPricing.push(`${customer.full_name} (ID: ${customer.unique_id}): No price for ${space.category} - ${space.property_type}`);
            continue;
          }
          amount += pricePerUnit * units;
        }

        if ((hasUnpricedSpace && amount === 0) || amount <= 0) {
          return { skipped: true };
        }

        const { data: custData } = await supabase
          .from('customers')
          .select('credit_balance, advance_balance, advance_months_covered')
          .eq('id', customer.id)
          .single();

        const creditBalance = Number(custData?.credit_balance || 0);
        const advanceBalance = Number(custData?.advance_balance || 0);
        const advanceMonthsCovered: string[] = Array.isArray(custData?.advance_months_covered)
          ? (custData!.advance_months_covered as string[])
          : [];

        // Fetch existing bill FIRST — never re-deduct balances against an already-paid month
        const { data: existingBill } = await supabase
          .from("customer_bills")
          .select("id, amount, paid_amount, status")
          .eq("customer_id", customer.id)
          .eq("billing_month", billingDate)
          .maybeSingle();

        const existingPaid = Number(existingBill?.paid_amount || 0);

        // If this month was explicitly covered by an advance payment plan, mark bill as paid
        if (advanceMonthsCovered.includes(billingMonth)) {
          if (existingBill) {
            if (existingBill.status !== 'paid' || existingPaid < amount) {
              await supabase
                .from('customer_bills')
                .update({ status: 'paid', paid_amount: amount, amount, updated_at: new Date().toISOString() })
                .eq('id', existingBill.id);
            }
          } else {
            await supabase.from('customer_bills').upsert({
              customer_id: customer.id,
              billing_month: billingDate,
              amount,
              due_date: dueDate,
              status: 'paid',
              paid_amount: amount,
            }, { onConflict: 'customer_id,billing_month' });
          }
          const remaining = advanceMonthsCovered.filter(m => m !== billingMonth);
          await supabase
            .from('customers')
            .update({ advance_months_covered: remaining, updated_at: new Date().toISOString() })
            .eq('id', customer.id);
          return { skipped: true, amount };
        }

        // 1. If bill already exists AND is fully paid, NEVER touch it — do NOT re-open or inflate historical bills
        if (existingBill && existingBill.status === 'paid') {
          return { skipped: true, amount: Number(existingBill.amount) };
        }

        // 2. Protect historical bills: If a bill already exists, preserve its original billed amount
        // New price rates from property_pricing only apply to newly generated bills for current/future months.
        const billAmount = existingBill ? Number(existingBill.amount) : amount;

        // Only the outstanding portion should draw from credit/advance
        let outstanding = existingBill ? Math.max(billAmount - existingPaid, 0) : billAmount;
        let appliedFromBalances = existingPaid; // paid_amount to persist on the bill

        if (!isPastMonth && outstanding > 0 && creditBalance > 0) {
          const creditDeduction = Math.min(creditBalance, outstanding);
          const newCreditBalance = creditBalance - creditDeduction;

          await supabase
            .from('customers')
            .update({ credit_balance: newCreditBalance, updated_at: new Date().toISOString() })
            .eq('id', customer.id);

          await supabase.from('advance_payment_transactions').insert({
            customer_id: customer.id,
            transaction_type: 'deduction',
            amount: creditDeduction,
            balance_before: creditBalance,
            balance_after: newCreditBalance,
            billing_month: billingDate,
            notes: `Credit balance deducted for ${billingMonth} billing (₦${billAmount.toLocaleString()})`,
          });

          outstanding -= creditDeduction;
          appliedFromBalances += creditDeduction;
          const fullyPaid = outstanding <= 0;
          if (resend) {
            await sendCreditDeductionEmail(resend, customer, billingMonth, creditDeduction, billAmount, newCreditBalance, fullyPaid);
          }
          await logCreditNotification(supabase, customer.id, billingMonth, creditDeduction, fullyPaid);
        }

        if (!isPastMonth && outstanding > 0 && advanceBalance > 0) {
          const deductionAmount = Math.min(advanceBalance, outstanding);
          const newBalance = advanceBalance - deductionAmount;

          const { error: updateError } = await supabase
            .from('customers')
            .update({ advance_balance: newBalance, updated_at: new Date().toISOString() })
            .eq('id', customer.id);

          if (!updateError) {
            await supabase.from('advance_payment_transactions').insert({
              customer_id: customer.id,
              transaction_type: 'deduction',
              amount: deductionAmount,
              balance_before: advanceBalance,
              balance_after: newBalance,
              billing_month: billingDate,
              notes: `Advance balance auto-deducted for ${billingMonth} billing (₦${billAmount.toLocaleString()})`,
            });
            outstanding -= deductionAmount;
            appliedFromBalances += deductionAmount;
          }
        }

        const finalStatus = outstanding <= 0 ? 'paid' : (appliedFromBalances > 0 ? 'partial' : 'unpaid');

        if (existingBill) {
          // If bill was already settled or no balance changes occurred, skip
          if (existingPaid === appliedFromBalances && Number(existingBill.amount) === billAmount && existingBill.status === finalStatus) {
            return { skipped: true, amount: billAmount };
          }
          const { error: updateError } = await supabase
            .from("customer_bills")
            .update({
              amount: billAmount, // Strictly preserves original billed amount; never inflates retroactively
              paid_amount: appliedFromBalances,
              status: finalStatus,
              updated_at: new Date().toISOString(),
            })
            .eq("id", existingBill.id);
          if (updateError) {
            return { error: `Failed to update bill for ${customer.full_name}: ${updateError.message}` };
          }
          return { updated: true, amount: billAmount };
        } else {
          const { error: insertError } = await supabase
            .from("customer_bills")
            .upsert({
              customer_id: customer.id,
              billing_month: billingDate,
              amount,
              due_date: dueDate,
              status: finalStatus,
              paid_amount: appliedFromBalances,
            }, { onConflict: 'customer_id,billing_month' });
          if (insertError) {
            return { error: `Failed to create bill for ${customer.full_name}: ${insertError.message}` };
          }
          return { created: true, amount };
        }
      } catch (err) {
        const errorMsg = err instanceof Error ? err.message : "Unknown error";
        return { skipped: true, error: `Error processing ${customer.full_name}: ${errorMsg}` };
      }
    };

    // Process customers in parallel chunks for fast bill generation
    const CHUNK_SIZE = 25;
    const allCustomers = customers as Customer[];
    for (let i = 0; i < allCustomers.length; i += CHUNK_SIZE) {
      const chunk = allCustomers.slice(i, i + CHUNK_SIZE);
      const results = await Promise.all(chunk.map(processCustomer));
      for (const r of results) {
        if (r.created) { billsCreated++; totalAmount += r.amount || 0; }
        else if (r.updated) { billsUpdated++; totalAmount += r.amount || 0; }
        else if (r.skipped) { billsSkipped++; if (r.amount) totalAmount += r.amount; }
        if (r.error) errors.push(r.error);
      }
    }

    // Combine missing pricing into errors
    if (missingPricing.length > 0) {
      errors.push(...missingPricing);
    }

    console.log(`Bills generated: ${billsCreated} created, ${billsUpdated} updated, ${billsSkipped} skipped`);

    return new Response(
      JSON.stringify({
        success: true,
        billsCreated,
        billsUpdated,
        billsSkipped,
        totalAmount,
        totalCustomers: customers.length,
        processedCustomers: billsCreated + billsUpdated,
        missingPricing: missingPricing.length > 0 ? missingPricing : undefined,
        errors: errors.length > 0 ? errors : undefined,
      }),
      { headers: { ...corsHeaders, "Content-Type": "application/json" }, status: 200 }
    );
  } catch (error) {
    console.error("Error generating bills:", error);
    return new Response(
      JSON.stringify({ error: error instanceof Error ? error.message : "Unknown error" }),
      { headers: { ...corsHeaders, "Content-Type": "application/json" }, status: 400 }
    );
  }
});
