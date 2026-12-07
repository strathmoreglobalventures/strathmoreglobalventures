import { requireAdmin, verifyAdminLoginPassword, logPasswordAudit } from "../_shared/security.ts";
import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
};

interface PropertySpace {
  category: string;
  property_type: string;
  units_occupied: number;
  custom_price?: number | null;
}

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const __auth = await requireAdmin(req);
    if (__auth.error) return __auth.error;
    const {
      customerId,
      billingMonth = "2026-01",
      password,
    }: { customerId?: string; billingMonth?: string; password?: string } =
      await req.json();

    if (!customerId) throw new Error("customerId is required");
    if (!password) throw new Error("Password is required");

    const pwOk = await verifyAdminLoginPassword(password);
    await logPasswordAudit(req, __auth.userId ?? null, "Generate single customer bill", pwOk, { customer_id: customerId, billing_month: billingMonth });
    if (!pwOk) {
      return new Response(
        JSON.stringify({ success: false, error: "Invalid password" }),
        { status: 401, headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }

    const supabase = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
    );

    // Fetch pricing
    const { data: pricingData, error: pricingError } = await supabase
      .from("property_pricing")
      .select("*");
    if (pricingError) throw pricingError;
    const pricingMap = new Map<string, number>();
    for (const p of pricingData || []) {
      pricingMap.set(`${p.housing_type}|${p.housing_subtype}`, Number(p.price));
    }

    // Fetch customer
    const { data: customer, error: custErr } = await supabase
      .from("customers")
      .select(
        "id, full_name, unique_id, property_spaces, pre_onboarding_paid_months, credit_balance, advance_balance, advance_months_covered",
      )
      .eq("id", customerId)
      .single();
    if (custErr || !customer) throw new Error("Customer not found");

    let spaces: PropertySpace[] | null = customer.property_spaces as any;
    if (typeof spaces === "string") {
      try { spaces = JSON.parse(spaces as any); } catch { spaces = []; }
    }
    if (!Array.isArray(spaces) || spaces.length === 0) {
      throw new Error("Customer has no property spaces configured");
    }

    const billingDate = `${billingMonth}-01`;
    const dueDate = `${billingMonth}-15`;

    // Skip if pre-onboarding paid
    const pre = (customer.pre_onboarding_paid_months || []) as string[];
    if (pre.includes(billingMonth)) {
      return new Response(
        JSON.stringify({ success: true, skipped: true, reason: "Pre-onboarding month covered" }),
        { headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }

    // Compute amount
    let amount = 0;
    const categoryMap: Record<string, string> = {
      Residential: "residential",
      Commercial: "commercial",
      Institutional: "institutional",
    };
    for (const s of spaces) {
      const units = s.units_occupied || 1;
      if (s.custom_price != null && Number(s.custom_price) > 0) {
        amount += Number(s.custom_price) * units;
        continue;
      }
      const ht = categoryMap[s.category] || s.category?.toLowerCase();
      const price = pricingMap.get(`${ht}|${s.property_type}`);
      if (price === undefined) {
        throw new Error(`No price configured for ${s.category} - ${s.property_type}`);
      }
      amount += price * units;
    }
    if (amount <= 0) throw new Error("Computed bill amount is 0");

    const advanceMonths: string[] = Array.isArray(customer.advance_months_covered)
      ? (customer.advance_months_covered as string[])
      : [];

    // Fetch existing bill FIRST — never re-deduct against an already-paid month
    const { data: existingBillRow } = await supabase
      .from("customer_bills")
      .select("id, amount, paid_amount, status")
      .eq("customer_id", customerId)
      .eq("billing_month", billingDate)
      .maybeSingle();

    const existingPaid = Number(existingBillRow?.paid_amount || 0);

    // If already fully paid for this month, do nothing (never re-deduct balances)
    if (existingBillRow && existingBillRow.status === "paid" && existingPaid >= amount) {
      return new Response(
        JSON.stringify({ success: true, skipped: true, reason: "Bill already fully paid", amount }),
        { headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }

    // If month explicitly covered by advance plan
    if (advanceMonths.includes(billingMonth)) {
      if (existingBillRow) {
        await supabase
          .from("customer_bills")
          .update({ status: "paid", paid_amount: amount, amount, updated_at: new Date().toISOString() })
          .eq("id", existingBillRow.id);
      } else {
        await supabase.from("customer_bills").insert({
          customer_id: customerId,
          billing_month: billingDate,
          amount,
          due_date: dueDate,
          status: "paid",
          paid_amount: amount,
        });
      }
      const remaining = advanceMonths.filter((m) => m !== billingMonth);
      await supabase
        .from("customers")
        .update({ advance_months_covered: remaining, updated_at: new Date().toISOString() })
        .eq("id", customerId);
      return new Response(
        JSON.stringify({ success: true, covered: "advance", amount }),
        { headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }

    let outstanding = Math.max(amount - existingPaid, 0);
    let appliedFromBalances = existingPaid;
    let creditBalance = Number(customer.credit_balance || 0);
    let advanceBalance = Number(customer.advance_balance || 0);

    // Apply credit against outstanding portion only
    if (outstanding > 0 && creditBalance > 0) {
      const deduction = Math.min(creditBalance, outstanding);
      const before = creditBalance;
      creditBalance -= deduction;
      outstanding -= deduction;
      appliedFromBalances += deduction;
      await supabase
        .from("customers")
        .update({ credit_balance: creditBalance, updated_at: new Date().toISOString() })
        .eq("id", customerId);
      await supabase.from("advance_payment_transactions").insert({
        customer_id: customerId,
        transaction_type: "deduction",
        amount: deduction,
        balance_before: before,
        balance_after: creditBalance,
        billing_month: billingDate,
        notes: `Credit applied to ${billingMonth} bill (₦${amount.toLocaleString()})`,
      });
    }

    if (outstanding > 0 && advanceBalance > 0) {
      const deduction = Math.min(advanceBalance, outstanding);
      const before = advanceBalance;
      advanceBalance -= deduction;
      outstanding -= deduction;
      appliedFromBalances += deduction;
      await supabase
        .from("customers")
        .update({ advance_balance: advanceBalance, updated_at: new Date().toISOString() })
        .eq("id", customerId);
      await supabase.from("advance_payment_transactions").insert({
        customer_id: customerId,
        transaction_type: "deduction",
        amount: deduction,
        balance_before: before,
        balance_after: advanceBalance,
        billing_month: billingDate,
        notes: `Advance balance applied to ${billingMonth} bill (₦${amount.toLocaleString()})`,
      });
    }

    const status = outstanding <= 0 ? "paid" : appliedFromBalances > 0 ? "partial" : "unpaid";

    if (existingBillRow) {
      await supabase
        .from("customer_bills")
        .update({ amount, paid_amount: appliedFromBalances, status, due_date: dueDate, updated_at: new Date().toISOString() })
        .eq("id", existingBillRow.id);
    } else {
      await supabase.from("customer_bills").insert({
        customer_id: customerId,
        billing_month: billingDate,
        amount,
        due_date: dueDate,
        status,
        paid_amount: appliedFromBalances,
      });
    }

    return new Response(
      JSON.stringify({ success: true, amount, paid_amount: appliedFromBalances, status }),
      { headers: { ...corsHeaders, "Content-Type": "application/json" } },
    );

  } catch (err) {
    const msg = err instanceof Error ? err.message : "Unknown error";
    return new Response(
      JSON.stringify({ success: false, error: msg }),
      { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } },
    );
  }
});
