import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const { unique_id } = await req.json();

    if (!unique_id && unique_id !== 0) {
      return new Response(JSON.stringify({ error: "Missing unique_id" }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const idNumber = Number(unique_id);
    if (isNaN(idNumber)) {
      return new Response(JSON.stringify({ error: "Invalid unique_id" }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const supabaseAdmin = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
    );

    const { data: customers, error } = await supabaseAdmin
      .from("customers")
      .select("id, full_name, email, mobile_number, whatsapp_number, user_id, identity_verified_at, password_set_at, updated_at")
      .eq("unique_id", idNumber)
      .order("updated_at", { ascending: false });

    if (error) {
      return new Response(JSON.stringify({ error: "Lookup failed" }), {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    if (!customers || customers.length === 0) {
      return new Response(JSON.stringify({ error: "Customer not found" }), {
        status: 404,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // Mask sensitive data before returning - only expose what's needed for auth flow
    const masked = customers.map((c) => ({
      id: c.id,
      full_name: maskName(c.full_name),
      email: c.email ? maskEmail(c.email) : null,
      mobile_number: c.mobile_number ? maskPhone(c.mobile_number) : null,
      whatsapp_number: c.whatsapp_number ? maskPhone(c.whatsapp_number) : null,
      user_id: c.user_id ? "linked" : null,
      // Status flags only (no timestamps) - enough to route the sign-in flow.
      identity_verified_at: c.identity_verified_at ? "verified" : null,
      password_set_at: c.password_set_at ? "set" : null,
      // Pass boolean flags for contact availability (needed for verification method selection)
      has_email: Boolean(c.email),
      has_mobile: Boolean(c.mobile_number),
      has_whatsapp: Boolean(c.whatsapp_number),
    }));

    return new Response(JSON.stringify({ customers: masked }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (error) {
    return new Response(
      JSON.stringify({ error: "Lookup failed" }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } },
    );
  }
});

function maskEmail(email: string): string {
  const [local, domain] = email.split("@");
  if (!local || !domain) return "***@***";
  return `${local[0]}***@***.${domain.split(".").pop()}`;
}

function maskPhone(phone: string): string {
  const cleaned = phone.replace(/\D/g, "");
  if (cleaned.length < 6) return "****";
  return `*******${cleaned.slice(-2)}`;
}

function maskName(name: string | null): string {
  if (!name) return "Customer";
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "Customer";
  const first = parts[0];
  const rest = parts.slice(1).map((p) => p[0].toUpperCase() + ".").join(" ");
  return rest ? `${first} ${rest}` : first;
}
