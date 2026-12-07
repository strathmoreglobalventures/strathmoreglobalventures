import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { corsHeaders, resolveOwnedCustomer } from "../_shared/customer-access.ts";

const PROCESSING_FEE = 200;

interface PaymentLinkRequest {
  customerId: string;
  amount: number;
  email: string;
  paymentType: 'full' | 'current';
}

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const { customerId, email, paymentType }: PaymentLinkRequest = await req.json();
    if (paymentType !== "full" && paymentType !== "current") {
      throw new Error("Invalid payment type");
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
      .select("id, unique_id, full_name, email")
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

    // Derive the amount server-side from the customer's outstanding bills.
    const { data: bills } = await supabase
      .from("customer_bills")
      .select("amount, paid_amount, billing_month, status")
      .eq("customer_id", customer.id)
      .neq("status", "paid")
      .order("billing_month", { ascending: false });
    const balances = (bills ?? []).map((b: any) => Math.max(0, Number(b.amount || 0) - Number(b.paid_amount || 0)));
    const amount = Math.round(
      paymentType === "full" ? balances.reduce((a: number, b: number) => a + b, 0) : (balances.find((b: number) => b > 0) ?? 0),
    );
    if (amount <= 0) {
      return new Response(JSON.stringify({ error: "There is no outstanding balance to pay." }), {
        headers: { ...corsHeaders, "Content-Type": "application/json" }, status: 400,
      });
    }

    const totalToCharge = amount + PROCESSING_FEE;
    const reference = `BILL_${customer.unique_id}_${Date.now()}_${paymentType}`;

    const { data: paymentRequest, error: prError } = await supabase
      .from("payment_requests")
      .insert({
        customer_id: customer.id,
        admin_id: ownership.userId!,
        amount,
        status: "pending",
        paystack_reference: reference,
      })
      .select()
      .single();

    if (prError) {
      throw new Error("Failed to create payment request");
    }

    const siteUrl = Deno.env.get("SITE_URL") || "https://sgvnigeria.com";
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
        callback_url: `${siteUrl}/customer-dashboard?payment=success`,
        metadata: {
          payment_request_id: paymentRequest.id,
          customer_id: customer.id,
          payment_type: paymentType,
          processing_fee: PROCESSING_FEE,
          bill_amount: amount,
          custom_fields: [
            { display_name: "Customer ID", variable_name: "customer_id", value: customer.unique_id?.toString() ?? "" },
            { display_name: "Customer Name", variable_name: "customer_name", value: customer.full_name },
            { display_name: "Payment Type", variable_name: "payment_type", value: paymentType === "full" ? "Full Payment" : "Current Month Only" },
            { display_name: "Processing Fee", variable_name: "processing_fee", value: `₦${PROCESSING_FEE}` },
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
        processing_fee: PROCESSING_FEE,
        bill_amount: amount,
        total_to_pay: totalToCharge,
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
      {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
        status: 400,
      }
    );
  }
});
