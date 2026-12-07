import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { corsHeaders, getAuthenticatedUser, createAdminClient } from "../_shared/customer-access.ts";

const PROCESSING_FEE = 200;

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const { paymentRequestId, email } = await req.json();

    const paystackSecretKey = Deno.env.get("PAYSTACK_SECRET_KEY");
    if (!paystackSecretKey) {
      throw new Error("PAYSTACK_SECRET_KEY not configured");
    }

    const auth = await getAuthenticatedUser(req);
    if (auth.error || !auth.userId) {
      return auth.error!;
    }

    const supabase = createAdminClient();
    const { data: paymentRequest, error: paymentRequestError } = await supabase
      .from("payment_requests")
      .select(`id, amount, customer_id, status, customers!inner(id, user_id, email)`)
      .eq("id", paymentRequestId)
      .maybeSingle();

    if (paymentRequestError || !paymentRequest) {
      return new Response(JSON.stringify({ error: "Payment request not found" }), {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
        status: 404,
      });
    }

    const ownedCustomer = Array.isArray(paymentRequest.customers) ? paymentRequest.customers[0] : paymentRequest.customers;
    if (!ownedCustomer || ownedCustomer.user_id !== auth.userId) {
      return new Response(JSON.stringify({ error: "Forbidden" }), {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
        status: 403,
      });
    }

    const resolvedEmail = (email || ownedCustomer.email || "").trim();

    if (!resolvedEmail) {
      return new Response(JSON.stringify({ error: "No email address on file for this customer" }), {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
        status: 400,
      });
    }

    if (ownedCustomer.email && resolvedEmail.toLowerCase() !== ownedCustomer.email.toLowerCase()) {
      return new Response(JSON.stringify({ error: "Email does not match the authenticated customer" }), {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
        status: 403,
      });
    }

    const billedAmount = Number(paymentRequest.amount || 0);
    if (billedAmount <= PROCESSING_FEE) {
      return new Response(
        JSON.stringify({ error: `Minimum payment is ₦${PROCESSING_FEE + 1}. ₦${PROCESSING_FEE} covers the transaction processing fee.` }),
        { headers: { ...corsHeaders, "Content-Type": "application/json" }, status: 400 }
      );
    }

    const reference = `pay_${paymentRequestId}_${Date.now()}`;
    const totalToCharge = billedAmount + PROCESSING_FEE;

    const paystackResponse = await fetch("https://api.paystack.co/transaction/initialize", {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${paystackSecretKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        email: resolvedEmail,
        amount: totalToCharge * 100,
        reference,
        callback_url: `${Deno.env.get("SITE_URL") || "https://sgvnigeria.com"}/customer-dashboard?payment=success`,
        metadata: {
          payment_request_id: paymentRequestId,
          processing_fee: PROCESSING_FEE,
          bill_amount: billedAmount,
          customer_id: ownedCustomer.id,
        },
      }),
    });

    const paystackData = await paystackResponse.json();
    if (!paystackData.status) {
      throw new Error(paystackData.message || "Failed to initialize payment");
    }

    const { error: updateError } = await supabase
      .from("payment_requests")
      .update({ paystack_reference: reference })
      .eq("id", paymentRequestId)
      .eq("customer_id", ownedCustomer.id);

    if (updateError) {
      throw new Error("Failed to update payment request");
    }

    return new Response(
      JSON.stringify({
        authorization_url: paystackData.data.authorization_url,
        access_code: paystackData.data.access_code,
        reference,
        email: resolvedEmail,
        processing_fee: PROCESSING_FEE,
        bill_amount: billedAmount,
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
