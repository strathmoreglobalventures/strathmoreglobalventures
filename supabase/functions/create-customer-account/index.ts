import { verifyVerificationToken } from "../_shared/security.ts";
import { buildCustomerAuthEmail, createAdminClient, corsHeaders, signInCustomerUser } from "../_shared/customer-auth.ts";
import { z } from "https://deno.land/x/zod@v3.22.4/mod.ts";

const BodySchema = z.object({
  customer_id: z.string().uuid("Invalid customer ID"),
  verification_token: z.string().min(10).max(512),
  password: z.string().min(6, "Password must be at least 6 characters").max(128, "Password too long"),
});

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

    const { customer_id, password } = parsed.data;

    if (!(await verifyVerificationToken(parsed.data.verification_token, customer_id))) {
      return new Response(
        JSON.stringify({ error: "Identity verification expired. Please verify your identity again." }),
        { status: 403, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const supabaseAdmin = createAdminClient();

    const { data: customer, error: custError } = await supabaseAdmin
      .from("customers")
      .select("id, unique_id, full_name, email, user_id, identity_verified_at")
      .eq("id", customer_id)
      .maybeSingle();

    if (custError || !customer) {
      return new Response(
        JSON.stringify({ error: "Customer not found" }),
        { status: 404, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // Identity is proven by the signed verification token above; the record
    // is only marked verified here, once the account is actually set up.


    let linkedUserId = customer.user_id;
    let authEmail: string | null = null;

    if (linkedUserId) {
      const { data: existingUserData, error: existingUserError } = await supabaseAdmin.auth.admin.getUserById(linkedUserId);
      if (existingUserError || !existingUserData.user?.email) {
        return new Response(
          JSON.stringify({ error: "Linked account not found" }),
          { status: 404, headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }

      authEmail = existingUserData.user.email;

      const { error: updateError } = await supabaseAdmin.auth.admin.updateUserById(linkedUserId, { password });
      if (updateError) {
        return new Response(
          JSON.stringify({ error: "Failed to update password: " + updateError.message }),
          { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }
    } else {
      authEmail = buildCustomerAuthEmail(customer);
      const { data: newUserData, error: createError } = await supabaseAdmin.auth.admin.createUser({
        email: authEmail,
        password,
        email_confirm: true,
        user_metadata: {
          full_name: customer.full_name,
          role: "customer",
          customer_id: customer.id,
          customer_unique_id: customer.unique_id,
          contact_email: customer.email,
        },
      });

      if (createError || !newUserData.user) {
        return new Response(
          JSON.stringify({ error: "Failed to create account: " + (createError?.message ?? "Unknown error") }),
          { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }

      linkedUserId = newUserData.user.id;
    }

    const passwordSetAt = new Date().toISOString();
    const { error: linkError } = await supabaseAdmin
      .from("customers")
      .update({
        user_id: linkedUserId,
        password_set_at: passwordSetAt,
        identity_verified_at: customer.identity_verified_at ?? passwordSetAt,
      })
      .eq("id", customer.id);

    if (linkError) {
      return new Response(
        JSON.stringify({ error: "Failed to link customer account: " + linkError.message }),
        { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const signInResult = await signInCustomerUser(authEmail!, password);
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
      JSON.stringify({ error: error instanceof Error ? error.message : "Unknown error" }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }
});
