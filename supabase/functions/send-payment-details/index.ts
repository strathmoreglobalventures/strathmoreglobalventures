import { requireAdmin } from "../_shared/security.ts";
import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { Resend } from "https://esm.sh/resend@2.0.0";
import { canSendEmail, recordEmailUsage } from "../_shared/email-quota.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
};

const STORAGE_BASE = "https://nllkahqtlghehndclpjw.supabase.co/storage/v1/object/public/email-assets";

const handler = async (req: Request): Promise<Response> => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const __auth = await requireAdmin(req);
    if (__auth.error) return __auth.error;
    const resendApiKey = Deno.env.get("RESEND_API_KEY");
    if (!resendApiKey) throw new Error("RESEND_API_KEY is not configured");

    const resend = new Resend(resendApiKey);
    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const supabaseKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const supabase = createClient(supabaseUrl, supabaseKey);

    // Enforce 100 emails/day quota limit
    const allowed = await canSendEmail(supabase, 1);
    if (!allowed) {
      return new Response(
        JSON.stringify({
          success: false,
          error: "Daily email limit of 100 reached. Please continue tomorrow or wait for the quota reset.",
        }),
        { status: 429, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const { customerId } = await req.json();

    const { data: customer, error: customerError } = await supabase
      .from("customers")
      .select(`*, housing_numbers (number, streets (name, estates (name)))`)
      .eq("id", customerId)
      .single();

    if (customerError || !customer) {
      return new Response(
        JSON.stringify({ success: false, error: "Customer not found" }),
        { status: 404, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    if (!customer.email) {
      return new Response(
        JSON.stringify({ success: false, error: "Customer has no email address" }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    if (!customer.paystack_dva_account_number) {
      return new Response(
        JSON.stringify({ success: false, error: "Customer has no dedicated virtual account" }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const housing = customer.housing_numbers as any;
    const street = housing?.streets as any;
    const estate = street?.estates as any;

    const addressParts = [
      housing?.number ? `House ${housing.number}` : null,
      street?.name ? `${street.name} Street` : null,
      estate?.name ? `${estate.name} Estate` : null,
    ].filter(Boolean);
    const fullAddress = addressParts.join(", ") || "Address on file";

    const { data: propertySpaces } = await supabase
      .from("customer_property_spaces")
      .select("category, property_type, units_occupied")
      .eq("customer_id", customerId);

    const displayName = customer.full_name || "Valued Customer";
    const dvaBaseName = (customer.paystack_dva_account_name || customer.full_name || displayName).toUpperCase();
    const dvaDisplayName = dvaBaseName.startsWith("STRATHMOREGLO/")
      ? dvaBaseName
      : `STRATHMOREGLO/${dvaBaseName.replace(/^STRATHMOREGLO\/?/i, "").trim()}`;

    const { data: chargeData } = await supabase
      .rpc('get_customer_monthly_charge', { p_customer_id: customerId });
    const formattedCharge = chargeData ? `₦${Number(chargeData).toLocaleString()}` : 'Standard Rate';

    const emailHtml = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Your Payment Details - SGV Waste Management</title>
</head>
<body style="margin:0;padding:0;background-color:#f1f5f0;font-family:'Segoe UI',Roboto,'Helvetica Neue',Arial,sans-serif;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color:#f1f5f0;padding:24px 12px;">
    <tr><td align="center">
      <table role="presentation" width="580" cellpadding="0" cellspacing="0" style="max-width:580px;width:100%;border-collapse:collapse;">
        <tr><td style="background-color:#ffffff;padding:20px 24px;border-radius:12px 12px 0 0;text-align:center;">
          <table role="presentation" cellpadding="0" cellspacing="0" style="margin:0 auto;"><tr>
            <td style="padding:0 10px;" valign="middle"><img src="${STORAGE_BASE}/sgv-logo.jpg" alt="SGV" width="44" height="44" style="width:44px;height:44px;border-radius:50%;display:block;" /></td>
            <td style="padding:0 10px;" valign="middle"><img src="${STORAGE_BASE}/lawma-logo.png" alt="LAWMA" width="auto" height="48" style="height:48px;width:auto;display:block;" /></td>
            <td style="padding:0 10px;" valign="middle"><img src="${STORAGE_BASE}/lagos-coat-of-arms.png" alt="Lagos State" width="auto" height="48" style="height:48px;width:auto;display:block;" /></td>
          </tr></table>
        </td></tr>
        <tr><td style="background:linear-gradient(135deg,#16a34a 0%,#15803d 100%);padding:20px 24px;text-align:center;">
          <h1 style="margin:0;color:#fff;font-size:20px;line-height:1.3;">Your Waste Management Payment Details</h1>
          <p style="margin:6px 0 0;color:rgba(255,255,255,0.85);font-size:13px;">Strathmore Global Ventures &middot; LAWMA PSP Operator</p>
        </td></tr>
        <tr><td style="background-color:#ffffff;padding:24px 20px;">
          <p style="margin:0 0 14px;font-size:15px;color:#374151;">Dear <strong>${displayName}</strong>,</p>
          <p style="margin:0 0 18px;font-size:13px;color:#6b7280;">Here are your official payment details for waste management services:</p>
          
          <div style="background-color:#f0fdf4;border-radius:8px;border-left:4px solid #22c55e;padding:16px;margin:0 0 18px;">
            <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="font-size:13px;">
              <tr><td style="padding:4px 0;color:#6b7280;width:40%;">Customer ID:</td><td style="font-weight:bold;font-size:15px;color:#166534;">${customer.unique_id}</td></tr>
              <tr><td style="padding:4px 0;color:#6b7280;">Address:</td><td style="font-weight:600;color:#374151;">${fullAddress}</td></tr>
              <tr><td style="padding:4px 0;color:#6b7280;">Account Name:</td><td style="font-weight:bold;color:#166534;">${dvaDisplayName}</td></tr>
              <tr><td style="padding:4px 0;color:#6b7280;">Account Number:</td><td style="font-weight:bold;font-family:monospace;font-size:18px;color:#15803d;letter-spacing:1px;">${customer.paystack_dva_account_number}</td></tr>
              <tr><td style="padding:4px 0;color:#6b7280;">Bank:</td><td style="font-weight:bold;color:#374151;">${customer.paystack_dva_bank_name || 'Wema Bank'}</td></tr>
              <tr><td style="padding:4px 0;color:#6b7280;">Monthly Charge:</td><td style="font-weight:bold;font-size:16px;color:#15803d;">${formattedCharge}</td></tr>
            </table>
          </div>

          ${propertySpaces && propertySpaces.length > 0 ? `
          <div style="background-color:#f8fafc;border-radius:8px;padding:12px 16px;margin:0 0 18px;">
            <p style="margin:0 0 6px;font-size:12px;font-weight:600;color:#475569;">Property Spaces:</p>
            ${propertySpaces.map((s: any) => `<p style="margin:2px 0;font-size:12px;color:#64748b;">&bull; ${s.category}: ${s.property_type} (${s.units_occupied} unit${s.units_occupied > 1 ? 's' : ''})</p>`).join("")}
          </div>` : ""}

          <div style="background-color:#eff6ff;border-radius:8px;padding:14px;margin:0 0 18px;border-left:4px solid #3b82f6;">
            <p style="color:#1e40af;font-size:13px;margin:0 0 6px;font-weight:600;">Two Convenient Ways to Pay:</p>
            <p style="color:#1e3a5f;font-size:12px;margin:0 0 4px;line-height:1.5;"><strong>1. Bank Transfer:</strong> Transfer to your dedicated virtual account above from any bank app. Payments are automatically recorded with no proof required.</p>
            <p style="color:#1e3a5f;font-size:12px;margin:0;line-height:1.5;"><strong>2. Pay Online:</strong> Visit <a href="https://sgvnigeria.com" style="color:#1e40af;font-weight:bold;text-decoration:underline;">sgvnigeria.com</a> to view payment history, download receipts, and view statements.</p>
          </div>

          <p style="color:#9ca3af;font-size:11px;text-align:center;margin:16px 0 0;">Questions? Visit <a href="https://sgvnigeria.com" style="color:#9ca3af;text-decoration:underline;">sgvnigeria.com</a> or call 08060799568, 08023123672</p>
        </td></tr>
        <tr><td style="text-align:center;padding:16px;background-color:#ffffff;border-radius:0 0 12px 12px;border-top:1px solid #e5e7eb;">
          <img src="${STORAGE_BASE}/sgv-logo.jpg" alt="SGV" width="28" height="28" style="width:28px;height:28px;border-radius:50%;display:inline-block;" />
          <p style="margin:6px 0 0;font-size:11px;color:#6b7280;font-weight:600;">Strathmore Global Ventures</p>
          <p style="margin:4px 0 0;font-size:10px;color:#9ca3af;">93 Yaya Abatan Street, Ogba, Ikeja, Lagos</p>
          <p style="margin:4px 0 0;font-size:10px;color:#9ca3af;">&copy; ${new Date().getFullYear()} SGV &middot; In partnership with LAWMA</p>
        </td></tr>
      </table>
    </td></tr>
  </table>
</body>
</html>`;

    const emailResponse = await resend.emails.send({
      from: "SGV Waste Management <bills@sgvnigeria.online>",
      reply_to: "bills@sgvnigeria.online",
      to: [customer.email],
      subject: `Your Payment Details - Customer ${customer.unique_id}`,
      html: emailHtml,
      headers: {
        "List-Unsubscribe": "<mailto:bills@sgvnigeria.online?subject=unsubscribe>",
        "X-Entity-Ref-ID": `payment-details-${customer.unique_id}-${Date.now()}`,
      },
      tags: [{ name: "category", value: "payment-details" }],
    });

    console.log("Email sent:", emailResponse);

    // Atomically increment quota counter
    await recordEmailUsage(supabase, 1);

    await supabase.from("notification_logs").insert({
      customer_id: customerId,
      channel: "email",
      status: "sent",
      sent_at: new Date().toISOString(),
      message_content: "Payment details sent",
    });

    return new Response(
      JSON.stringify({ success: true }),
      { headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  } catch (error: any) {
    console.error("Error sending payment details:", error);
    return new Response(
      JSON.stringify({ success: false, error: error.message }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }
};

serve(handler);
￼Enter { requireAdmin } from "../_shared/security.ts";
import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { Resend } from "https://esm.sh/resend@2.0.0";
import { canSendEmail, recordEmailUsage } from "../_shared/email-quota.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
};

const STORAGE_BASE = "https://nllkahqtlghehndclpjw.supabase.co/storage/v1/object/public/email-assets";

const handler = async (req: Request): Promise<Response> => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const __auth = await requireAdmin(req);
    if (__auth.error) return __auth.error;
    const resendApiKey = Deno.env.get("RESEND_API_KEY");
    if (!resendApiKey) throw new Error("RESEND_API_KEY is not configured");

    const resend = new Resend(resendApiKey);
    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const supabaseKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const supabase = createClient(supabaseUrl, supabaseKey);

    // Enforce 100 emails/day quota limit
    const allowed = await canSendEmail(supabase, 1);
    if (!allowed) {
      return new Response(
        JSON.stringify({
          success: false,
          error: "Daily email limit of 100 reached. Please continue tomorrow or wait for the quota reset.",
        }),
        { status: 429, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const { customerId } = await req.json();

    const { data: customer, error: customerError } = await supabase
      .from("customers")
      .select(`*, housing_numbers (number, streets (name, estates (name)))`)
      .eq("id", customerId)
      .single();

    if (customerError || !customer) {
      return new Response(
        JSON.stringify({ success: false, error: "Customer not found" }),
        { status: 404, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    if (!customer.email) {
      return new Response(
        JSON.stringify({ success: false, error: "Customer has no email address" }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    if (!customer.paystack_dva_account_number) {
      return new Response(
        JSON.stringify({ success: false, error: "Customer has no dedicated virtual account" }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const housing = customer.housing_numbers as any;
    const street = housing?.streets as any;
    const estate = street?.estates as any;

    const addressParts = [
      housing?.number ? `House ${housing.number}` : null,
      street?.name ? `${street.name} Street` : null,
      estate?.name ? `${estate.name} Estate` : null,
    ].filter(Boolean);
    const fullAddress = addressParts.join(", ") || "Address on file";

    const { data: propertySpaces } = await supabase
      .from("customer_property_spaces")
      .select("category, property_type, units_occupied")
      .eq("customer_id", customerId);

    const displayName = customer.full_name || "Valued Customer";
    const dvaBaseName = (customer.paystack_dva_account_name || customer.full_name || displayName).toUpperCase();
    const dvaDisplayName = dvaBaseName.startsWith("STRATHMOREGLO/")
      ? dvaBaseName
      : `STRATHMOREGLO/${dvaBaseName.replace(/^STRATHMOREGLO\/?/i, "").trim()}`;

    const { data: chargeData } = await supabase
      .rpc('get_customer_monthly_charge', { p_customer_id: customerId });
    const formattedCharge = chargeData ? `₦${Number(chargeData).toLocaleString()}` : 'Standard Rate';

