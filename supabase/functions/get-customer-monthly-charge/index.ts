import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { corsHeaders, resolveOwnedCustomer } from "../_shared/customer-access.ts";
import { resolveAuthoritativeMonthlyCharge } from "../_shared/customer-pricing.ts";

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const { customerId } = await req.json();

    if (!customerId) {
      return new Response(JSON.stringify({ error: "customerId is required" }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const ownership = await resolveOwnedCustomer(req, customerId);
    if ("error" in ownership) {
      return ownership.error!;
    }

    const supabase = ownership.supabaseAdmin;
    const { data: customer, error: customerError } = await supabase
      .from("customers")
      .select("id, property_spaces")
      .eq("id", ownership.customer.id)
      .maybeSingle();

    if (customerError || !customer) {
      return new Response(JSON.stringify({ error: "Customer not found" }), {
        status: 404,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const { monthlyCharge, missingPricing, source } = await resolveAuthoritativeMonthlyCharge(supabase, customer);

    return new Response(JSON.stringify({ monthlyCharge, missingPricing, source }), {
      status: 200,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (error) {
    return new Response(JSON.stringify({ error: error instanceof Error ? error.message : "Unknown error" }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
