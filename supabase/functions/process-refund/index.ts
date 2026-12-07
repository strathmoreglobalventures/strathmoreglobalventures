import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { z } from "https://deno.land/x/zod@v3.22.4/mod.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
};

const BodySchema = z.object({
  paymentRequestId: z.string().uuid("Invalid payment request ID"),
});

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    // Validate input
    const rawBody = await req.json();
    const parsed = BodySchema.safeParse(rawBody);
    if (!parsed.success) {
      return new Response(
        JSON.stringify({ error: parsed.error.issues[0]?.message || "Invalid input" }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const { paymentRequestId } = parsed.data;
    console.log("Processing refund for payment request:", paymentRequestId);

    const paystackSecretKey = Deno.env.get("PAYSTACK_SECRET_KEY");
    if (!paystackSecretKey) {
      throw new Error("PAYSTACK_SECRET_KEY not configured");
    }

    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const supabaseServiceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const supabase = createClient(supabaseUrl, supabaseServiceKey);

    // Require admin authentication
    const authHeader = req.headers.get("Authorization");
    if (authHeader?.startsWith("Bearer ")) {
      const anonClient = createClient(supabaseUrl, Deno.env.get("SUPABASE_ANON_KEY")!, {
        global: { headers: { Authorization: authHeader } },
      });
      const token = authHeader.replace("Bearer ", "");
      const { data: claims, error: claimsErr } = await anonClient.auth.getClaims(token);
      if (claimsErr || !claims?.claims?.sub) {
        return new Response(JSON.stringify({ error: "Unauthorized" }), {
          status: 401, headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
      // Verify admin role
      const { data: roleCheck } = await supabase
        .from("user_roles")
        .select("role")
        .eq("user_id", claims.claims.sub)
        .in("role", ["admin", "super_admin"])
        .maybeSingle();
      if (!roleCheck) {
        return new Response(JSON.stringify({ error: "Forbidden" }), {
          status: 403, headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
    } else {
      return new Response(JSON.stringify({ error: "Unauthorized" }), {
        status: 401, headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const { data: paymentRequest, error: fetchError } = await supabase
      .from("payment_requests")
      .select("*")
      .eq("id", paymentRequestId)
      .single();

    if (fetchError || !paymentRequest) {
      console.error("Error fetching payment request:", fetchError);
      throw new Error("Payment request not found");
    }

    if (paymentRequest.status !== "paid") {
      throw new Error("Only paid transactions can be refunded");
    }

    if (paymentRequest.refunded_at) {
      throw new Error("This transaction has already been refunded");
    }

    if (!paymentRequest.paystack_reference) {
      throw new Error("No Paystack reference found for this transaction");
    }

    const verifyResponse = await fetch(
      `https://api.paystack.co/transaction/verify/${encodeURIComponent(paymentRequest.paystack_reference)}`,
      {
        method: "GET",
        headers: {
          "Authorization": `Bearer ${paystackSecretKey}`,
          "Content-Type": "application/json",
        },
      }
    );

    const verifyData = await verifyResponse.json();

    if (!verifyData.status || !verifyData.data) {
      throw new Error("Could not verify transaction with Paystack");
    }

    const transactionId = verifyData.data.id;

    const refundResponse = await fetch("https://api.paystack.co/refund", {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${paystackSecretKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        transaction: transactionId,
      }),
    });

    const refundData = await refundResponse.json();

    if (!refundData.status && refundData.message?.toLowerCase().includes('refund already exist')) {
      const { error: updateError } = await supabase
        .from("payment_requests")
        .update({
          status: "refunded",
          refunded_at: new Date().toISOString(),
        })
        .eq("id", paymentRequestId);

      if (updateError) {
        console.error("Error updating payment request:", updateError);
      }

      return new Response(
        JSON.stringify({
          success: true,
          message: "Refund was already processed by Paystack",
          already_exists: true,
        }),
        {
          headers: { ...corsHeaders, "Content-Type": "application/json" },
          status: 200,
        }
      );
    }

    if (!refundData.status) {
      throw new Error(refundData.message || "Failed to process refund with Paystack");
    }

    const { error: updateError } = await supabase
      .from("payment_requests")
      .update({
        status: "refunded",
        refunded_at: new Date().toISOString(),
        refund_reference: refundData.data?.reference || null,
      })
      .eq("id", paymentRequestId);

    if (updateError) {
      console.error("Error updating payment request:", updateError);
      throw new Error("Refund processed but failed to update database");
    }

    return new Response(
      JSON.stringify({
        success: true,
        message: "Refund processed successfully",
        refund_reference: refundData.data?.reference,
      }),
      {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
        status: 200,
      }
    );
  } catch (error) {
    console.error("Error processing refund:", error);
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
