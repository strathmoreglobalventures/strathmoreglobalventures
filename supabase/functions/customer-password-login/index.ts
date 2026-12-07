import { createAdminClient, corsHeaders, signInCustomerUser } from "../_shared/customer-auth.ts";


Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const { customer_id, password } = await req.json();

    if (!customer_id || !password) {
      return new Response(JSON.stringify({ error: "Missing required fields" }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const supabaseAdmin = createAdminClient();

    const { data: customer, error: customerError } = await supabaseAdmin
      .from("customers")
      .select("id, full_name, unique_id, user_id, identity_verified_at, password_set_at")
      .eq("id", customer_id)
      .maybeSingle();

    if (customerError || !customer) {
      return new Response(JSON.stringify({ error: "Invalid customer ID or password." }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    if (!customer.identity_verified_at || !customer.password_set_at || !customer.user_id) {
      return new Response(JSON.stringify({ error: "Invalid customer ID or password." }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const { data: userData, error: userError } = await supabaseAdmin.auth.admin.getUserById(customer.user_id);

    if (userError || !userData.user?.email) {
      return new Response(JSON.stringify({ error: "Invalid customer ID or password." }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const ua = req.headers.get("user-agent") || "";
    const ip =
      req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
      req.headers.get("cf-connecting-ip") ||
      req.headers.get("x-real-ip") ||
      null;
    const isMobile = /Mobi|Android|iPhone|iPad/i.test(ua);

    const signInResult = await signInCustomerUser(userData.user.email, password);
    if (signInResult.error) {
      // Log failed attempt (best-effort)
      try {
        await supabaseAdmin.from("customer_login_logs").insert({
          customer_id: customer.id,
          customer_unique_id: customer.unique_id != null ? String(customer.unique_id) : null,
          customer_full_name: customer.full_name ?? null,
          user_id: customer.user_id ?? null,
          login_method: "password",
          user_agent: ua,
          ip_address: ip,
          device_type: isMobile ? "mobile" : "desktop",
          success: false,
        });
      } catch (_) { /* noop */ }
      return signInResult.error;
    }

    // Log successful login (best-effort, never block)
    try {
      await supabaseAdmin.from("customer_login_logs").insert({
        customer_id: customer.id,
        customer_unique_id: customer.unique_id != null ? String(customer.unique_id) : null,
        customer_full_name: customer.full_name ?? null,
        user_id: customer.user_id ?? null,
        login_method: "password",
        user_agent: ua,
        ip_address: ip,
        device_type: isMobile ? "mobile" : "desktop",
        success: true,
      });
    } catch (_) { /* noop */ }

    return new Response(JSON.stringify({ success: true, session: signInResult.session }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (error: unknown) {
    return new Response(JSON.stringify({ error: "Sign-in failed. Please try again." }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
