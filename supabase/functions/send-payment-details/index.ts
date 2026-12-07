import { requireAdmin } from "../_shared/security.ts";
import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { Resend } from "https://esm.sh/resend@2.0.0";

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

    const { customerId } = await req.json();

    const { data: customer, error: customerError } = await supabase
      .from("customers")
      .select(`*, housing_numbers (number, streets (name, estates (name)))`)
      .eq("id", customerId)
      .single();

    if (customerError || !customer) throw new Error("Customer not found");
    if (!customer.email) throw new Error("Customer has no email address");
    if (!customer.paystack_dva_account_number) throw new Error("Customer has no virtual account");

    const housingNumber = customer.housing_numbers?.number || '';
    const streetName = customer.housing_numbers?.streets?.name || '';
    const estateName = customer.housing_numbers?.streets?.estates?.name || '';
    const fullAddress = housingNumber && streetName && estateName
      ? `No ${housingNumber}, ${streetName} street, ${estateName} estate, Ifako-Ijaiye L. G. A, Lagos state, Nigeria.`
      : 'Address not available';

    const propertySpaces = customer.property_spaces || [];
    let totalMonthlyCharge = 0;
    for (const space of propertySpaces) {
      const { data: pricing } = await supabase
        .from('property_pricing')
        .select('price')
        .eq('housing_type', space.category)
        .eq('housing_subtype', space.property_type)
        .maybeSingle();
      if (pricing) totalMonthlyCharge += pricing.price * space.units_occupied;
    }

    const displayName = customer.business_name || customer.full_name;
    const formattedCharge = new Intl.NumberFormat('en-NG', { style: 'currency', currency: 'NGN', minimumFractionDigits: 0, maximumFractionDigits: 0 }).format(totalMonthlyCharge);

    const propertyDetailsHtml = propertySpaces.length > 0
      ? propertySpaces.map((space: any) => `
          <tr>
            <td style="padding:6px 0;color:#64748b;font-size:13px;">${space.category}</td>
            <td style="padding:6px 0;color:#1e293b;font-weight:600;text-align:right;font-size:13px;">${space.property_type} (${space.units_occupied} unit${space.units_occupied > 1 ? 's' : ''})</td>
          </tr>`).join('')
      : '<tr><td colspan="2" style="padding:6px 0;color:#94a3b8;text-align:center;font-size:13px;">No property details available</td></tr>';

    const emailHtml = `<!DOCTYPE html>
<html lang="en" xmlns="http://www.w3.org/1999/xhtml">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <meta http-equiv="X-UA-Compatible" content="IE=edge">
  <meta name="x-apple-disable-message-reformatting">
  <meta name="format-detection" content="telephone=no,address=no,email=no,date=no,url=no">
  <title>Your Payment Details</title>
  <style>
    *{margin:0;padding:0}body,table,td,a{-webkit-text-size-adjust:100%;-ms-text-size-adjust:100%}
    @media only screen and (max-width:620px){.email-container{width:100%!important}.pad-mobile{padding:16px!important}}
  </style>
</head>
<body style="margin:0;padding:0;background-color:#f1f5f0;font-family:'Segoe UI',Roboto,'Helvetica Neue',Arial,sans-serif;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color:#f1f5f0;">
    <tr><td align="center" style="padding:24px 12px;">
      <table role="presentation" class="email-container" width="580" cellpadding="0" cellspacing="0" style="max-width:580px;width:100%;border-collapse:collapse;">
        <!-- Logos -->
        <tr><td style="background-color:#fff;padding:20px 24px;border-radius:12px 12px 0 0;text-align:center;">
          <table role="presentation" cellpadding="0" cellspacing="0" style="margin:0 auto;"><tr>
            <td style="padding:0 10px;" valign="middle"><img src="${STORAGE_BASE}/sgv-logo.jpg" alt="SGV" width="44" height="44" style="width:44px;height:44px;border-radius:50%;display:block;" /></td>
            <td style="padding:0 10px;" valign="middle"><img src="${STORAGE_BASE}/lawma-logo.png" alt="LAWMA" height="48" style="height:48px;width:auto;display:block;" /></td>
            <td style="padding:0 10px;" valign="middle"><img src="${STORAGE_BASE}/lagos-coat-of-arms.png" alt="Lagos State" height="48" style="height:48px;width:auto;display:block;" /></td>
          </tr></table>
        </td></tr>
        <!-- Header -->
        <tr><td style="background:linear-gradient(135deg,#1a5632,#2d7a4a);padding:24px;text-align:center;">
          <h1 style="color:#fff;margin:0;font-size:20px;">Your Payment Details</h1>
          <p style="color:#c6f0d5;margin:8px 0 0;font-size:13px;">Waste Management Service</p>
        </td></tr>
        <!-- Content -->
        <tr><td style="background-color:#fff;padding:24px 20px;" class="pad-mobile">
          <p style="color:#334155;font-size:15px;margin:0 0 4px;">Dear <strong>${displayName}</strong>,</p>
          <p style="color:#64748b;font-size:13px;margin:0 0 4px;">Customer ID: <strong>${customer.unique_id}</strong></p>
          <p style="color:#64748b;font-size:12px;margin:0 0 20px;">📍 ${fullAddress}</p>

          <p style="color:#475569;font-size:13px;margin:0 0 18px;line-height:1.5;">
            Below are your dedicated virtual account details for making waste management payments. You can transfer directly to this account at any time.
          </p>

          <!-- DVA Box -->
          <div style="background-color:#f0fdf4;border:2px solid #22c55e;border-radius:10px;padding:20px;margin:0 0 20px;">
            <h3 style="color:#15803d;margin:0 0 12px;font-size:15px;">🏦 Virtual Account Details</h3>
            <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="font-size:14px;">
              <tr><td style="padding:5px 0;color:#64748b;">Account Name:</td><td style="padding:5px 0;color:#1e293b;font-weight:700;text-align:right;">${(() => { const b = (customer.paystack_dva_account_name || customer.full_name || "").toUpperCase(); return b.startsWith("STRATHMOREGLO/") ? b : `STRATHMOREGLO/${b.replace(/^STRATHMOREGLO\/?/i, "").trim()}`; })()}</td></tr>
              <tr><td style="padding:5px 0;color:#64748b;">Account Number:</td><td style="padding:5px 0;color:#1e293b;font-weight:700;font-family:monospace;font-size:18px;text-align:right;">${customer.paystack_dva_account_number}</td></tr>
              <tr><td style="padding:5px 0;color:#64748b;">Bank:</td><td style="padding:5px 0;color:#1e293b;font-weight:700;text-align:right;">${customer.paystack_dva_bank_name}</td></tr>
            </table>
          </div>

          <!-- Property Details -->
          <div style="background-color:#f9fafb;border:1px solid #e5e7eb;border-radius:8px;padding:16px;margin:0 0 20px;">
            <h3 style="color:#15803d;margin:0 0 10px;font-size:14px;">📋 Property Details</h3>
            <table role="presentation" width="100%" cellpadding="0" cellspacing="0">${propertyDetailsHtml}</table>
            <div style="border-top:1px solid #d1d5db;margin:10px 0 0;padding-top:10px;">
              <table role="presentation" width="100%"><tr>
                <td style="color:#374151;font-weight:600;font-size:13px;">Monthly Charge:</td>
                <td style="color:#16a34a;font-weight:800;font-size:17px;text-align:right;">${formattedCharge}</td>
              </tr></table>
            </div>
          </div>

          <!-- Two Ways to Pay -->
          <div style="background-color:#eff6ff;border-radius:8px;padding:14px;margin:0 0 16px;">
            <p style="color:#1e40af;font-size:13px;margin:0;line-height:1.5;">
              💡 <strong>Two ways to pay:</strong> Transfer to your virtual account above, or pay online at <a href="https://sgvnigeria.com" style="color:#1e40af;font-weight:bold;text-decoration:underline;">sgvnigeria.com</a> where you can view payment history, download receipts, and statements.
            </p>
          </div>

          <p style="color:#9ca3af;font-size:11px;text-align:center;margin:16px 0 0;">SGV Waste Management Services &middot; 08060799568, 08023123672</p>
        </td></tr>
        <!-- Footer -->
        <tr><td style="text-align:center;padding:16px;background-color:#fff;border-radius:0 0 12px 12px;border-top:1px solid #e5e7eb;">
          <img src="${STORAGE_BASE}/sgv-logo.jpg" alt="SGV" width="28" height="28" style="width:28px;height:28px;border-radius:50%;display:inline-block;" />
          <p style="margin:6px 0 0;font-size:11px;color:#6b7280;font-weight:600;">Strathmore Global Ventures</p>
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
