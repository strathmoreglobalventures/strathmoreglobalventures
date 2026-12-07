import { createAdminClient, corsHeaders, signInCustomerUser } from "../_shared/customer-auth.ts";
import { z } from "https://deno.land/x/zod@v3.22.4/mod.ts";

const BodySchema = z.object({
  customer_id: z.string().uuid("Invalid customer ID"),
  reset_code: z.string().regex(/^\d{6}$/, "Invalid reset code"),
  new_password: z.string().min(6, "Password must be at least 6 characters").max(128, "Password too long"),
});

const sha256Hex = async (value: string) => {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, "0")).join("");
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const rawBody = await req.json();
    const parsed = BodySchema.safeParse(rawBody);
    if (!parsed.success) {
      return new Response(
        JSON.stringify({ error: parsed.error.issues[0]?.message || "Invalid input" }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const { customer_id, reset_code, new_password } = parsed.data;

    const supabaseAdmin = createAdminClient();

    const { data: customer, error: custError } = await supabaseAdmin
      .from("customers")
      .select("id, user_id, identity_verified_at")
      .eq("id", customer_id)
      .maybeSingle();

    if (custError || !customer) {
      return new Response(
        JSON.stringify({ error: "Customer not found" }),
        { status: 404, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    if (!customer.user_id) {
      return new Response(
        JSON.stringify({ error: "Customer has no linked account. Please create your password again." }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    if (!customer.identity_verified_at) {
      return new Response(
        JSON.stringify({ error: "Identity verification must be completed before password reset" }),
        { status: 403, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // Verify the one-time code that was emailed to the customer's registered
    // address. This proves control of the account's out-of-band channel.
    const codeHash = await sha256Hex(`${customer.id}:${reset_code}`);
    const { data: codeRow } = await supabaseAdmin
      .from("password_reset_codes")
      .select("id, expires_at, used_at")
      .eq("customer_id", customer.id)
      .eq("code_hash", codeHash)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    if (!codeRow || codeRow.used_at || new Date(codeRow.expires_at).getTime() < Date.now()) {
      return new Response(
        JSON.stringify({ error: "Invalid or expired reset code. Please request a new one." }),
        { status: 403, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // Mark the code used before making any change so it cannot be replayed.
    await supabaseAdmin
      .from("password_reset_codes")
      .update({ used_at: new Date().toISOString() })
      .eq("id", codeRow.id);

    const { data: userData, error: userError } = await supabaseAdmin.auth.admin.getUserById(customer.user_id);
    if (userError || !userData.user?.email) {
      return new Response(
        JSON.stringify({ error: "Linked account not found" }),
        { status: 404, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const { error: updateError } = await supabaseAdmin.auth.admin.updateUserById(customer.user_id, {
      password: new_password,
    });

    if (updateError) {
      return new Response(
        JSON.stringify({ error: "Failed to update password. Please try again." }),
        { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    await supabaseAdmin
      .from("customers")
      .update({ password_set_at: new Date().toISOString() })
      .eq("id", customer.id);

    const signInResult = await signInCustomerUser(userData.user.email, new_password);
    if (signInResult.error) return signInResult.error;

    return new Response(
      JSON.stringify({
        success: true,
        session: signInResult.session,
      }),
      { headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  } catch (error: unknown) {
    return new Response(
      JSON.stringify({ error: "An unexpected error occurred" }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }
});
