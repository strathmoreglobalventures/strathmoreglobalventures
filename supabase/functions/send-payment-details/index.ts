import { requireAdmin } from "../_shared/security.ts";
import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { Resend } from "https://esm.sh/resend@2.0.0";
import { canSendEmail, recordEmailUsage } from "../_shared/email-quota.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
};

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const auth = await requireAdmin(req);
    if (auth.error) return auth.error;

    const resendApiKey = Deno.env.get("RESEND_API_KEY");
    if (!resendApiKey) {
      throw new Error("RESEND_API_KEY is not configured");
    }

    const resend = new Resend(resendApiKey);
    const supabase = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!
    );

    const { customerId } = await req.json();
    if (!customerId) {
      throw new Error("customerId is required");
    }

    const quota = await canSendEmail(supabase);
    if (!quota.allowed) {
      return new Response(
        JSON.stringify({
          error: "Daily email limit reached (100 emails/day). Please try again tomorrow.",
          quota,
        }),
        { status: 429, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const { data: customer, error: customerError } = await supabase
      .from("customers")
      .select("id, full_name, email, unique_id, paystack_dva_account_number, paystack_dva_bank_name, paystack_dva_account_name, housing_numbers!inner(number, streets!inner(name, estates!inner(name)))")
      .eq("id", customerId)
      .single();

    if (customerError || !customer) {
      throw new Error("Customer not found");
    }

    if (!customer.email) {
      throw new Error("Customer has no email address");
    }

    if (!customer.paystack_dva_account_number) {
      throw new Error("Customer has no Dedicated Virtual Account");
    }

    const rawDvaName = (customer.paystack_dva_account_name || customer.full_name || "").toUpperCase();
    const dvaDisplayName = rawDvaName.startsWith("STRATHMOREGLO/")
      ? rawDvaName
      : `STRATHMOREGLO/${rawDvaName.replace(/^STRATHMOREGLO\/?/i, "").trim()}`;

    const housing = (customer as any).housing_numbers;
    const street = housing?.streets;
    const estate = street?.estates;
    const address = housing
      ? `No ${housing.number}, ${street?.name || ""} street, ${estate?.name || ""} estate`
      : "";

    const emailHtml = `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Your Payment Details - SGV</title>
</head>
<body style="margin: 0; padding: 0; background-color: #f4f4f5; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif;">
  <table width="100%" cellpadding="0" cellspacing="0" style="background-color: #f4f4f5; padding: 24px 0;">
    <tr><td align="center">
      <table width="100%" style="max-width: 520px; background: #ffffff; border-radius: 12px; overflow: hidden; box-shadow: 0 2px 8px rgba(0,0,0,0.06);">
        <tr>
          <td style="background: linear-gradient(135deg, #10b981 0%, #059669 100%); padding: 28px 24px; text-align: center;">
            <h1 style="color: #ffffff; margin: 0; font-size: 20px; font-weight: 700;">STRATHMORE GLOBAL VENTURES</h1>
            <p style="color: rgba(255,255,255,0.9); margin: 6px 0 0; font-size: 13px;">Waste Management Services</p>
          </td>
        </tr>
        <tr>
          <td style="padding: 28px 24px;">
            <p style="margin: 0 0 16px; font-size: 15px; color: #18181b;">Dear <strong>${customer.full_name}</strong>,</p>
            <p style="margin: 0 0 20px; font-size: 14px; color: #52525b; line-height: 1.5;">Here are your payment details and dedicated bank account information for your waste collection bill:</p>
            <table width="100%" style="background: #f8fafc; border-radius: 8px; border: 1px solid #e2e8f0; margin-bottom: 20px; font-size: 13px;" cellpadding="8">
              <tr><td style="color: #64748b;">Customer ID</td><td style="font-weight: 600; color: #0f172a; text-align: right;">${customer.unique_id}</td></tr>
              ${address ? `<tr><td style="color: #64748b;">Address</td><td style="font-weight: 600; color: #0f172a; text-align: right;">${address}</td></tr>` : ""}
            </table>
            <div style="background: #f0fdf4; border: 2px solid #86efac; border-radius: 10px; padding: 20px; margin-bottom: 20px; text-align: center;">
              <p style="margin: 0 0 4px; font-size: 12px; color: #15803d; text-transform: uppercase; font-weight: 600;">Dedicated Account Number</p>
              <p style="margin: 0 0 8px; font-size: 28px; font-weight: 800; color: #166534; font-family: monospace; letter-spacing: 2px;">${customer.paystack_dva_account_number}</p>
              <p style="margin: 0; font-size: 14px; color: #166534;"><strong>Bank:</strong> ${customer.paystack_dva_bank_name}</p>
              <p style="margin: 4px 0 0; font-size: 12px; color: #15803d;"><strong>Account Name:</strong> ${dvaDisplayName}</p>
            </div>
            <div style="background: #eff6ff; border-left: 4px solid #3b82f6; padding: 12px 16px; border-radius: 0 8px 8px 0; margin-bottom: 20px;">
              <p style="margin: 0; font-size: 13px; color: #1e40af; line-height: 1.5;"><strong>Universal ₦200 Transaction Fee:</strong> A universal ₦200 transaction fee applies to all payments. Please ensure your transfer exceeds ₦200 for your waste bill to be credited.</p>
            </div>
            <div style="text-align: center; margin-top: 24px;">
              <a href="https://sgvnigeria.com" style="display: inline-block; background: #10b981; color: #ffffff; text-decoration: none; padding: 12px 28px; border-radius: 8px; font-size: 14px; font-weight: 600;">Visit Customer Portal</a>
            </div>
          </td>
        </tr>
        <tr>
          <td style="background: #f8fafc; padding: 16px 24px; text-align: center; border-top: 1px solid #e2e8f0;">
            <p style="margin: 0; font-size: 11px; color: #94a3b8;">Strathmore Global Ventures &middot; Waste Management Services &middot; bills@sgvnigeria.com</p>
          </td>
        </tr>
      </table>
    </td></tr>
  </table>
</body>
</html>`;

    const fromEmail = Deno.env.get("RESEND_FROM_EMAIL") || "SGV Waste Management <bills@sgvnigeria.com>";
    const replyToEmail = Deno.env.get("RESEND_REPLY_TO") || "strathmoreglobalventures@gmail.com";

    const emailResponse = await resend.emails.send({
      from: fromEmail,
      reply_to: replyToEmail,
      to: [customer.email],
      subject: `Your Payment Details - Customer ${customer.unique_id}`,
      html: emailHtml,
      headers: {
        "List-Unsubscribe": "<mailto:bills@sgvnigeria.com?subject=unsubscribe>",
        "X-Entity-Ref-ID": `payment-details-${customer.unique_id}-${Date.now()}`,
      },
      tags: [{ name: "category", value: "payment-details" }],
    });

    await recordEmailUsage(supabase);

    await supabase.from("notification_logs").insert({
      customer_id: customerId,
      channel: "email",
      status: "sent",
      message_content: `Payment details sent to ${customer.email}`,
      sent_at: new Date().toISOString(),
    });

    return new Response(
      JSON.stringify({ success: true, emailId: emailResponse.data?.id }),
      { headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  } catch (error: any) {
    console.error("Error sending payment details:", error);
    return new Response(
      JSON.stringify({ error: error.message }),
      { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }
});
