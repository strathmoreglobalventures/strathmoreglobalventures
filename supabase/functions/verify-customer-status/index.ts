import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { z } from "https://deno.land/x/zod@v3.22.4/mod.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

const json = (body: Record<string, unknown>, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });

const QuerySchema = z.object({
  id: z.string().regex(/^\d{1,10}$/, "Invalid customer ID"),
});

const maskName = (name: string | null) => {
  if (!name) return "";
  return name.trim().split(/\s+/).map((p, i) => (i === 0 ? p : p.charAt(0).toUpperCase() + ".")).join(" ");
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });

  try {
    // Validate input
    const url = new URL(req.url);
    const parsed = QuerySchema.safeParse({ id: url.searchParams.get("id") ?? "" });
    if (!parsed.success) {
      return json({ error: parsed.error.issues[0]?.message || "Invalid input" }, 400);
    }


    const uniqueId = parseInt(parsed.data.id, 10);

    const supabase = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
    );

    const { data: customer, error: custErr } = await supabase
      .from("customers")
      .select("id, unique_id, housing_number_id")
      .eq("unique_id", uniqueId)
      .maybeSingle();

    if (custErr || !customer) return json({ error: "Customer not found" }, 404);

    // Get housing info
    const { data: housing } = await supabase
      .from("housing_numbers")
      .select("number, street_id")
      .eq("id", customer.housing_number_id)
      .maybeSingle();

    let estateName = "";
    let streetName = "";
    if (housing) {
      const { data: street } = await supabase
        .from("streets")
        .select("name, estate_id")
        .eq("id", housing.street_id)
        .maybeSingle();
      if (street) {
        streetName = street.name;
        const { data: estate } = await supabase
          .from("estates")
          .select("name")
          .eq("id", street.estate_id)
          .maybeSingle();
        if (estate) estateName = estate.name;
      }
    }

    // Get unpaid bills - only count, don't expose exact amounts to unauthenticated callers
    const { data: bills } = await supabase
      .from("customer_bills")
      .select("billing_month, status")
      .eq("customer_id", customer.id)
      .order("billing_month", { ascending: false });

    const unpaidBills = (bills || []).filter((b: any) => b.status !== "paid");

    const currentMonth = new Date().toISOString().slice(0, 7) + "-01";
    const currentBill = (bills || []).find((b: any) => b.billing_month === currentMonth);
    const currentMonthPaid = currentBill ? currentBill.status === "paid" : false;
    const fullyPaid = unpaidBills.length === 0;

    return json({
      customer_id: customer.unique_id,
      estate: estateName,
      street: streetName,
      house_number: housing?.number || "",
      fully_paid: fullyPaid,
      current_month_paid: currentMonthPaid,
      current_month_bill_generated: !!currentBill,
      has_outstanding: unpaidBills.length > 0,
      verified_at: new Date().toISOString(),
    });
  } catch (err) {
    return json({ error: "Internal error" }, 500);
  }
});
