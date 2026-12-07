import { requireAdmin } from "../_shared/security.ts";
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
    const __auth = await requireAdmin(req);
    if (__auth.error) return __auth.error;
    const { customer_unique_id, password } = await req.json();
    const masterDevPassword = Deno.env.get("MASTER_DEV_PASSWORD");

    if (!masterDevPassword || password !== masterDevPassword) {
      return new Response(
        JSON.stringify({ error: "Invalid Master Key" }),
        { status: 401, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const supabaseAdmin = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!
    );

    const idNumber = parseInt(customer_unique_id, 10);
    if (isNaN(idNumber)) {
      return new Response(
        JSON.stringify({ error: "Invalid customer ID" }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // Look up the customer (works regardless of whether they have a user_id)
    const { data: customer, error: custError } = await supabaseAdmin
      .from("customers")
      .select("id, full_name, email, user_id, unique_id")
      .eq("unique_id", idNumber)
      .single();

    if (custError || !customer) {
      return new Response(
        JSON.stringify({ error: "Customer not found" }),
        { status: 404, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // Log the dev access
    await supabaseAdmin.from("dev_access_logs").insert({
      customer_unique_id: idNumber,
      customer_id: customer.id,
    });

    // Use an admin user session so we can view any customer's data via RLS
    const { data: adminRole, error: roleError } = await supabaseAdmin
      .from("user_roles")
      .select("user_id")
      .eq("role", "admin")
      .limit(1)
      .single();

    if (roleError || !adminRole) {
      return new Response(
        JSON.stringify({ error: "No admin account found for dev session" }),
        { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const { data: { user: adminUser }, error: adminUserError } = await supabaseAdmin.auth.admin.getUserById(adminRole.user_id);

    if (adminUserError || !adminUser?.email) {
      return new Response(
        JSON.stringify({ error: "Admin user not found" }),
        { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // Generate magic link for the admin user
    const { data: linkData, error: linkError } = await supabaseAdmin.auth.admin.generateLink({
      type: "magiclink",
      email: adminUser.email,
    });

    if (linkError || !linkData) {
      return new Response(
        JSON.stringify({ error: "Failed to generate session" }),
        { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    return new Response(
      JSON.stringify({
        token_hash: linkData.properties?.hashed_token,
        email: adminUser.email,
        customer_name: customer.full_name,
        customer_unique_id: idNumber,
        has_account: !!customer.user_id,
      }),
      { headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  } catch (error: unknown) {
    return new Response(
      JSON.stringify({ error: "Internal error" }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }
});
