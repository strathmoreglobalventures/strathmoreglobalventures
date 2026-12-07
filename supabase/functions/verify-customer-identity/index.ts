import { signVerificationToken } from "../_shared/security.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { Resend } from "https://esm.sh/resend@2.0.0";
import { z } from "https://deno.land/x/zod@v3.22.4/mod.ts";


const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
};

const jsonResponse = (body: Record<string, unknown>, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });

const normalizePhone = (value: string) => {
  let cleaned = value.replace(/\D/g, "");
  if (cleaned.startsWith("234") && cleaned.length > 10) cleaned = `0${cleaned.slice(3)}`;
  if (!cleaned.startsWith("0") && cleaned.length === 10) cleaned = `0${cleaned}`;
  return cleaned;
};

const maskEmail = (email: string) => {
  const [local, domain] = email.split("@");
  if (!domain) return "***@***.***";
  const maskedLocal = local.length > 2
    ? local[0] + "*".repeat(local.length - 2) + local[local.length - 1]
    : "*".repeat(local.length);
  return `${maskedLocal}@${domain}`;
};

const sha256Hex = async (value: string) => {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, "0")).join("");
};

const BodySchema = z.object({
  customer_id: z.string().uuid("Invalid customer ID"),
  verification_method: z.enum(["email", "mobile_number", "whatsapp_number"], {
    errorMap: () => ({ message: "Invalid verification method" }),
  }),
  verification_value: z.string().min(1, "Verification value is required").max(255, "Value too long"),
  purpose: z.enum(["create", "reset"]).optional().default("create"),
});

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const rawBody = await req.json();
    const parsed = BodySchema.safeParse(rawBody);
    if (!parsed.success) {
      return jsonResponse({ error: parsed.error.issues[0]?.message || "Invalid input" }, 400);
    }

    const { customer_id, verification_method, verification_value, purpose } = parsed.data;

    const supabaseAdmin = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
    );

    const { data: customer, error: customerError } = await supabaseAdmin
      .from("customers")
      .select("id, full_name, email, mobile_number, whatsapp_number")
      .eq("id", customer_id)
      .maybeSingle();

    if (customerError || !customer) {
      return jsonResponse({ error: "Customer not found" }, 404);
    }

    const actualValue = customer[verification_method as "email" | "mobile_number" | "whatsapp_number"];

    if (!actualValue) {
      return jsonResponse({ error: "Selected verification method is unavailable" }, 400);
    }

    const submitted = verification_method === "email"
      ? String(verification_value).trim().toLowerCase()
      : normalizePhone(String(verification_value));
    const expected = verification_method === "email"
      ? String(actualValue).trim().toLowerCase()
      : normalizePhone(String(actualValue));

    if (submitted !== expected) {
      return jsonResponse({ error: "The information you entered does not match our records" }, 400);
    }

    // Password resets require an out-of-band proof: a one-time code delivered
    // to the customer's registered email address. Knowing the contact details
    // alone is never enough to take over the account.
    if (purpose === "reset") {
      if (!customer.email) {
        return jsonResponse({
          error: "No email address is registered on this account. Please contact support to reset your password.",
        }, 400);
      }

      const resendApiKey = Deno.env.get("RESEND_API_KEY");
      if (!resendApiKey) {
        return jsonResponse({ error: "Password reset is temporarily unavailable. Please contact support." }, 503);
      }

      const code = String(crypto.getRandomValues(new Uint32Array(1))[0] % 1000000).padStart(6, "0");
      const codeHash = await sha256Hex(`${customer.id}:${code}`);
      const expiresAt = new Date(Date.now() + 10 * 60 * 1000).toISOString();

      // Invalidate any previous unused codes for this customer.
      await supabaseAdmin
        .from("password_reset_codes")
        .update({ used_at: new Date().toISOString() })
        .eq("customer_id", customer.id)
        .is("used_at", null);

      const { error: insertError } = await supabaseAdmin
        .from("password_reset_codes")
        .insert({ customer_id: customer.id, code_hash: codeHash, expires_at: expiresAt });

      if (insertError) {
        return jsonResponse({ error: "Failed to start password reset. Please try again." }, 500);
      }

      const resend = new Resend(resendApiKey);
      const firstName = String(customer.full_name || "Customer").split(" ")[0];
      const { error: sendError } = await resend.emails.send({
        from: "SGV Waste Management <bills@sgvnigeria.online>",
        reply_to: "bills@sgvnigeria.online",
        to: [customer.email],
        subject: "Your Password Reset Code | SGV",
        html: `
          <div style="font-family: Arial, sans-serif; max-width: 480px; margin: 0 auto; padding: 24px;">
            <h2 style="color: #0f172a; margin-bottom: 8px;">Password Reset Code</h2>
            <p style="color: #334155;">Hello ${firstName},</p>
            <p style="color: #334155;">We received a request to reset the password on your SGV Waste Management account. Use the code below to continue:</p>
            <div style="font-size: 32px; letter-spacing: 8px; font-weight: bold; color: #0f172a; background: #f1f5f9; border-radius: 8px; text-align: center; padding: 16px; margin: 16px 0;">${code}</div>
            <p style="color: #334155;">This code expires in 10 minutes. If you did not request a password reset, you can ignore this email — your password will stay the same.</p>
            <p style="color: #64748b; font-size: 12px; margin-top: 24px;">Strathmore Global Ventures — LAWMA Waste Management</p>
          </div>`,
        tags: [{ name: "category", value: "password-reset" }],
      });

      if (sendError) {
        console.error("Reset code email failed:", sendError);
        return jsonResponse({ error: "Failed to send the reset code. Please try again." }, 500);
      }

      return jsonResponse({ success: true, reset_code_sent: true, masked_email: maskEmail(customer.email) });
    }

    const verification_token = await signVerificationToken(customer.id);
    return jsonResponse({ success: true, verification_token });
  } catch (error) {
    return jsonResponse({ error: "Internal error" }, 500);
  }
});
