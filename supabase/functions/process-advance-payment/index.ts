import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { corsHeaders, resolveOwnedCustomer } from "../_shared/customer-access.ts";
import { resolveAuthoritativeMonthlyCharge } from "../_shared/customer-pricing.ts";

const PROCESSING_FEE = 200;

interface AdvancePaymentRequest {
  customerId: string;
  selectedMonths: string[];
  email: string;
}

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const { customerId, selectedMonths, email }: AdvancePaymentRequest = await req.json();

    if (!customerId || !selectedMonths || selectedMonths.length === 0 || !email) {
      throw new Error("Missing required fields");
    }

    const paystackSecretKey = Deno.env.get("PAYSTACK_SECRET_KEY");
    if (!paystackSecretKey) {
      throw new Error("PAYSTACK_SECRET_KEY not configured");
    }

    const ownership = await resolveOwnedCustomer(req, customerId);
    if ("error" in ownership) {
      return ownership.error!;
    }

    const supabase = ownership.supabaseAdmin;
    const { data: customer, error: customerError } = await supabase
      .from("customers")
      .select("id, unique_id, full_name, email, advance_balance, credit_balance, property_spaces")
      .eq("id", ownership.customer.id)
      .maybeSingle();

    if (customerError || !customer) {
      throw new Error("Customer not found");
    }

    if (customer.email && email && customer.email.toLowerCase() !== email.toLowerCase()) {
      return new Response(JSON.stringify({ error: "Email does not match the authenticated customer" }), {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
        status: 403,
      });
    }

    const { monthlyCharge, missingPricing, source } = await resolveAuthoritativeMonthlyCharge(supabase, customer);
    if (monthlyCharge <= 0) {
      return new Response(JSON.stringify({
        error: "Monthly charge unavailable",
        message: "Your monthly charge is currently unavailable. Please contact support before paying in advance.",
      }), {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
        status: 400,
      });
    }

    if (missingPricing.length > 0 && source === "property_pricing") {
      return new Response(JSON.stringify({
        error: "Monthly charge could not be resolved",
        message: "Your monthly charge is not fully configured yet. Please contact support before paying in advance.",
      }), {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
        status: 400,
      });
    }

    const totalBillAmount = selectedMonths.length * monthlyCharge;
    if (totalBillAmount <= PROCESSING_FEE) {
      return new Response(
        JSON.stringify({ error: `Minimum payment is ₦${PROCESSING_FEE + 1}. ₦${PROCESSING_FEE} covers the transaction processing fee.` }),
        { headers: { ...corsHeaders, "Content-Type": "application/json" }, status: 400 }
      );
    }

    const currentMonth = new Date();
    const currentMonthStr = `${currentMonth.getFullYear()}-${String(currentMonth.getMonth() + 1).padStart(2, '0')}-01`;

    const { data: bills } = await supabase
      .from("customer_bills")
      .select("billing_month, status, amount, paid_amount")
      .eq("customer_id", customer.id);

    const currentBill = bills?.find((bill: any) => bill.billing_month === currentMonthStr);
    const currentMonthPaid = currentBill ? currentBill.status === 'paid' : true;
    const totalArrears = (bills || [])
      .filter((bill: any) => bill.status !== 'paid')
      .reduce((sum: number, bill: any) => sum + (Number(bill.amount) - Number(bill.paid_amount)), 0);

    if (!currentMonthPaid || totalArrears > 0) {
      return new Response(
        JSON.stringify({ error: "Eligibility check failed", message: "You have an outstanding balance. Please clear all dues before making an advance payment." }),
        { headers: { ...corsHeaders, "Content-Type": "application/json" }, status: 400 }
      );
    }

    let adjustedBillAmount = totalBillAmount;
    const creditBalance = Number(customer.credit_balance || 0);
    let creditDeduction = 0;

    if (creditBalance > 0) {
      creditDeduction = Math.min(creditBalance, adjustedBillAmount);
      adjustedBillAmount -= creditDeduction;
      const newCreditBalance = creditBalance - creditDeduction;

      await supabase
        .from('customers')
        .update({ credit_balance: newCreditBalance, updated_at: new Date().toISOString() })
        .eq('id', customer.id)
        .eq('user_id', ownership.userId!);

      await supabase.from('advance_payment_transactions').insert({
        customer_id: customer.id,
        transaction_type: 'deduction',
        amount: creditDeduction,
        balance_before: creditBalance,
        balance_after: newCreditBalance,
        notes: `Credit balance applied to advance payment (₦${creditDeduction.toLocaleString()} deducted)`,
      });
    }

    if (adjustedBillAmount <= 0) {
      const currentAdvBalance = Number(customer.advance_balance || 0);
      const newAdvBalance = currentAdvBalance + totalBillAmount;

      await supabase
        .from('customers')
        .update({ advance_balance: newAdvBalance, advance_months_covered: selectedMonths, updated_at: new Date().toISOString() })
        .eq('id', customer.id)
        .eq('user_id', ownership.userId!);

      await supabase.from('advance_payment_transactions').insert({
        customer_id: customer.id,
        transaction_type: 'deposit',
        amount: totalBillAmount,
        balance_before: currentAdvBalance,
        balance_after: newAdvBalance,
        months_covered: selectedMonths,
        notes: `Advance payment fully covered by credit balance for ${selectedMonths.length} month(s)` ,
      });

      return new Response(
        JSON.stringify({
          success: true,
          message: `Credit balance fully covered the advance payment of ₦${totalBillAmount.toLocaleString()}`,
          credit_deducted: creditDeduction,
          monthly_charge: monthlyCharge,
        }),
        { headers: { ...corsHeaders, "Content-Type": "application/json" }, status: 200 }
      );
    }

    const totalToCharge = adjustedBillAmount + PROCESSING_FEE;
    const reference = `ADV_${customer.unique_id}_${Date.now()}`;

    const { data: paymentRequest, error: prError } = await supabase
      .from("payment_requests")
      .insert({
        customer_id: customer.id,
        admin_id: ownership.userId!,
        amount: totalBillAmount,
        status: "pending",
        paystack_reference: reference,
      })
      .select()
      .single();

    if (prError) {
      throw new Error("Failed to create payment request");
    }

    const siteUrl = Deno.env.get("SITE_URL") || req.headers.get("origin") || "https://lawma.lovable.app";
    const paystackResponse = await fetch("https://api.paystack.co/transaction/initialize", {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${paystackSecretKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        email,
        amount: totalToCharge * 100,
        reference,
        callback_url: `${siteUrl}/customer-dashboard?payment=success&type=advance`,
        metadata: {
          payment_request_id: paymentRequest.id,
          customer_id: customer.id,
          payment_type: "advance",
          processing_fee: PROCESSING_FEE,
          bill_amount: totalBillAmount,
          selected_months: selectedMonths,
          monthly_charge: monthlyCharge,
          custom_fields: [
            { display_name: "Customer ID", variable_name: "customer_id", value: customer.unique_id?.toString() ?? "" },
            { display_name: "Customer Name", variable_name: "customer_name", value: customer.full_name },
            { display_name: "Payment Type", variable_name: "payment_type", value: "Advance Payment" },
            { display_name: "Processing Fee", variable_name: "processing_fee", value: `₦${PROCESSING_FEE}` },
            { display_name: "Months", variable_name: "months", value: selectedMonths.join(", ") },
          ],
        },
      }),
    });

    const paystackData = await paystackResponse.json();
    if (!paystackData.status) {
      throw new Error(paystackData.message || "Failed to initialize payment");
    }

    return new Response(
      JSON.stringify({
        authorization_url: paystackData.data.authorization_url,
        reference,
        access_code: paystackData.data.access_code,
        totalAmount: totalBillAmount,
        processing_fee: PROCESSING_FEE,
        total_to_pay: totalToCharge,
        monthly_charge: monthlyCharge,
      }),
      {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
        status: 200,
      }
    );
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : "Unknown error";
    return new Response(
      JSON.stringify({ error: errorMessage }),
      { headers: { ...corsHeaders, "Content-Type": "application/json" }, status: 400 }
    );
  }
});
