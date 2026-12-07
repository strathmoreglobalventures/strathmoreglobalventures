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
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });

  const auth = await requireAdmin(req);
  if (auth.error) return auth.error;

  try {
    const resendApiKey = Deno.env.get("RESEND_API_KEY");
    if (!resendApiKey) throw new Error("RESEND_API_KEY is not configured");

    const resend = new Resend(resendApiKey);
    const supabase = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);

    const { customerIds, method } = await req.json();
    if (!customerIds || !Array.isArray(customerIds) || customerIds.length === 0) throw new Error("customerIds array is required");
    if (!method || !["email", "whatsapp"].includes(method)) throw new Error("method must be 'email' or 'whatsapp'");

    const results = { successful: 0, failed: 0, errors: [] as string[] };

    for (const customerId of customerIds) {
      try {
        const { data: customer, error: customerError } = await supabase
          .from("customers")
          .select(`*, housing_numbers!inner(number, streets!inner(name, estates!inner(name)))`)
          .eq("id", customerId)
          .single();

        if (customerError || !customer) { results.failed++; results.errors.push(`Customer ${customerId}: Not found`); continue; }

        const estateName = customer.housing_numbers.streets.estates.name;
        const streetName = customer.housing_numbers.streets.name;
        const housingNumber = customer.housing_numbers.number;
        const fullAddress = `No ${housingNumber}, ${streetName} street, ${estateName} estate, Ifako-Ijaiye L. G. A, Lagos state, Nigeria.`;
        const displayName = customer.business_name || customer.full_name;

        const propertySpaces = customer.property_spaces || [];
        let totalMonthlyCharge = 0;
        for (const space of propertySpaces) {
          const { data: pricing } = await supabase.from('property_pricing').select('price').eq('housing_type', space.category).eq('housing_subtype', space.property_type).maybeSingle();
          if (pricing) totalMonthlyCharge += pricing.price * space.units_occupied;
        }

        const formattedCharge = new Intl.NumberFormat('en-NG', { style: 'currency', currency: 'NGN', minimumFractionDigits: 0, maximumFractionDigits: 0 }).format(totalMonthlyCharge);

        if (method === "email") {
          if (!customer.email) { results.failed++; results.errors.push(`${customer.unique_id}: No email`); await supabase.from("notification_logs").insert({ customer_id: customerId, channel: "email", status: "failed", error_message: "No email address" }); continue; }
          if (!customer.paystack_dva_account_number) { results.failed++; results.errors.push(`${customer.unique_id}: No virtual account`); await supabase.from("notification_logs").insert({ customer_id: customerId, channel: "email", status: "failed", error_message: "No virtual account" }); continue; }

          const propertyRows = propertySpaces.length > 0
            ? propertySpaces.map((s: any) => `<tr><td style="padding:5px 0;color:#64748b;font-size:13px;">${s.category}</td><td style="padding:5px 0;color:#1e293b;font-weight:600;text-align:right;font-size:13px;">${s.property_type} (${s.units_occupied} unit${s.units_occupied > 1 ? 's' : ''})</td></tr>`).join('')
            : '<tr><td colspan="2" style="padding:5px 0;color:#94a3b8;text-align:center;font-size:12px;">No property details</td></tr>';

          const emailHtml = `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1.0"><meta http-equiv="X-UA-Compatible" content="IE=edge"><meta name="x-apple-disable-message-reformatting"><meta name="format-detection" content="telephone=no,address=no,email=no,date=no,url=no"><style>*{margin:0;padding:0}body,table,td,a{-webkit-text-size-adjust:100%;-ms-text-size-adjust:100%}@media only screen and (max-width:620px){.ec{width:100%!important}.pm{padding:16px!important}}</style></head>
          <body style="margin:0;padding:0;background-color:#f1f5f0;font-family:'Segoe UI',Roboto,'Helvetica Neue',Arial,sans-serif;">
            <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color:#f1f5f0;">
              <tr><td align="center" style="padding:24px 12px;">
                <table role="presentation" class="ec" width="580" cellpadding="0" cellspacing="0" style="max-width:580px;width:100%;border-collapse:collapse;">
                  <tr><td style="background-color:#fff;padding:18px 20px;border-radius:12px 12px 0 0;text-align:center;">
                    <table role="presentation" cellpadding="0" cellspacing="0" style="margin:0 auto;"><tr>
                      <td style="padding:0 8px;" valign="middle"><img src="${STORAGE_BASE}/sgv-logo.jpg" alt="SGV" width="40" height="40" style="width:40px;height:40px;border-radius:50%;display:block;" /></td>
                      <td style="padding:0 8px;" valign="middle"><img src="${STORAGE_BASE}/lawma-logo.png" alt="LAWMA" height="44" style="height:44px;width:auto;display:block;" /></td>
                      <td style="padding:0 8px;" valign="middle"><img src="${STORAGE_BASE}/lagos-coat-of-arms.png" alt="Lagos State" height="44" style="height:44px;width:auto;display:block;" /></td>
                    </tr></table>
                  </td></tr>
                  <tr><td style="background:linear-gradient(135deg,#1a5632,#2d7a4a);padding:22px 24px;text-align:center;">
                    <h1 style="color:#fff;margin:0;font-size:20px;">Your Payment Details</h1>
                    <p style="color:#c6f0d5;margin:6px 0 0;font-size:12px;">Waste Management Service</p>
                  </td></tr>
                  <tr><td style="background-color:#fff;padding:22px 20px;" class="pm">
                    <p style="color:#334155;font-size:14px;margin:0 0 4px;">Dear <strong>${displayName}</strong>,</p>
                    <p style="color:#64748b;font-size:12px;margin:0 0 4px;">Customer ID: <strong>${customer.unique_id}</strong></p>
                    <p style="color:#64748b;font-size:11px;margin:0 0 18px;">${fullAddress}</p>
                    <p style="color:#475569;font-size:13px;margin:0 0 16px;line-height:1.5;">Below are your dedicated virtual account details. Transfer directly at any time.</p>
                    <div style="background-color:#f0fdf4;border:2px solid #22c55e;border-radius:10px;padding:18px;margin:0 0 16px;">
                      <h3 style="color:#15803d;margin:0 0 10px;font-size:14px;">Virtual Account Details</h3>
                      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="font-size:13px;">
                        <tr><td style="padding:4px 0;color:#64748b;">Account Name:</td><td style="padding:4px 0;color:#1e293b;font-weight:700;text-align:right;">${(() => { const b = (customer.paystack_dva_account_name || customer.full_name || "").toUpperCase(); return b.startsWith("STRATHMOREGLO/") ? b : `STRATHMOREGLO/${b.replace(/^STRATHMOREGLO\/?/i, "").trim()}`; })()}</td></tr>
                        <tr><td style="padding:4px 0;color:#64748b;">Account No:</td><td style="padding:4px 0;color:#1e293b;font-weight:700;font-family:monospace;font-size:17px;text-align:right;">${customer.paystack_dva_account_number}</td></tr>
                        <tr><td style="padding:4px 0;color:#64748b;">Bank:</td><td style="padding:4px 0;color:#1e293b;font-weight:700;text-align:right;">${customer.paystack_dva_bank_name}</td></tr>
                      </table>
                    </div>
                    <div style="background-color:#f9fafb;border:1px solid #e5e7eb;border-radius:8px;padding:14px;margin:0 0 16px;">
                      <h3 style="color:#15803d;margin:0 0 8px;font-size:13px;">Property Details</h3>
                      <table role="presentation" width="100%" cellpadding="0" cellspacing="0">${propertyRows}</table>
                      <div style="border-top:1px solid #d1d5db;margin:8px 0 0;padding-top:8px;">
                        <table role="presentation" width="100%"><tr><td style="color:#374151;font-weight:600;font-size:12px;">Monthly Charge:</td><td style="color:#16a34a;font-weight:800;font-size:16px;text-align:right;">${formattedCharge}</td></tr></table>
                      </div>
                    </div>
                    <div style="background-color:#eff6ff;border-radius:8px;padding:12px;margin:0 0 14px;">
                      <p style="color:#1e40af;font-size:12px;margin:0;line-height:1.5;"><strong>Two ways to pay:</strong> Transfer to your virtual account, or pay online at <a href="https://sgvnigeria.com" style="color:#1e40af;font-weight:bold;text-decoration:underline;">sgvnigeria.com</a> to view history, download receipts & statements.</p>
                    </div>
                    <p style="color:#9ca3af;font-size:10px;text-align:center;margin:12px 0 0;">SGV Waste Management &middot; 08060799568, 08023123672</p>
                  </td></tr>
                  <tr><td style="text-align:center;padding:14px;background-color:#fff;border-radius:0 0 12px 12px;border-top:1px solid #e5e7eb;">
                    <img src="${STORAGE_BASE}/sgv-logo.jpg" alt="SGV" width="26" height="26" style="width:26px;height:26px;border-radius:50%;display:inline-block;" />
                    <p style="margin:6px 0 0;font-size:11px;color:#6b7280;font-weight:600;">Strathmore Global Ventures</p>
                    <p style="margin:4px 0 0;font-size:10px;color:#9ca3af;">&copy; ${new Date().getFullYear()} SGV &middot; In partnership with LAWMA</p>
                  </td></tr>
                </table>
              </td></tr>
            </table>
          </body></html>`;

          try {
            await resend.emails.send({
              from: "SGV Waste Management <bills@sgvnigeria.online>",
              reply_to: "bills@sgvnigeria.online",
              to: [customer.email],
              subject: `Your Payment Details - Customer ${customer.unique_id}`,
              html: emailHtml,
              headers: {
                "List-Unsubscribe": "<mailto:bills@sgvnigeria.online?subject=unsubscribe>",
                "X-Entity-Ref-ID": `payment-details-${customer.id}-${Date.now()}`,
              },
              tags: [{ name: "category", value: "payment-details" }],
            });
            results.successful++;
            await supabase.from("notification_logs").insert({ customer_id: customerId, channel: "email", status: "sent", sent_at: new Date().toISOString(), message_content: `Payment details sent` });
          } catch (emailError: any) {
            results.failed++;
            results.errors.push(`${customer.unique_id}: ${emailError.message}`);
            await supabase.from("notification_logs").insert({ customer_id: customerId, channel: "email", status: "failed", error_message: emailError.message });
          }
        } else if (method === "whatsapp") {
          if (!customer.whatsapp_number) { results.failed++; results.errors.push(`${customer.unique_id}: No WhatsApp`); await supabase.from("notification_logs").insert({ customer_id: customerId, channel: "whatsapp", status: "failed", error_message: "No WhatsApp number" }); continue; }
          if (!customer.paystack_dva_account_number) { results.failed++; results.errors.push(`${customer.unique_id}: No virtual account`); await supabase.from("notification_logs").insert({ customer_id: customerId, channel: "whatsapp", status: "failed", error_message: "No virtual account" }); continue; }

          const propertyText = propertySpaces.length > 0
            ? propertySpaces.map((s: any) => `${s.category}: ${s.property_type} (${s.units_occupied} unit${s.units_occupied > 1 ? 's' : ''})`).join('\n')
            : 'No property details';

          const dvaBaseName = (customer.paystack_dva_account_name || customer.full_name || displayName || "").toUpperCase();
          const dvaDisplayName = dvaBaseName.startsWith("STRATHMOREGLO/")
            ? dvaBaseName
            : `STRATHMOREGLO/${dvaBaseName.replace(/^STRATHMOREGLO\/?/i, "").trim()}`;
          const whatsappMessage = `Hello ${displayName}!\n\n*Your Payment Details*\n\nCustomer ID: ${customer.unique_id}\n${fullAddress}\n\n*Virtual Account Details:*\nAccount Name: ${dvaDisplayName}\nAccount Number: ${customer.paystack_dva_account_number}\nBank: ${customer.paystack_dva_bank_name}\n\n*Property Details*\n${propertyText}\n\n*Monthly Charge:* ${formattedCharge}\n\nTwo ways to pay: Transfer to your virtual account or visit sgvnigeria.com\n\nSGV Waste Management Services`;

          results.successful++;
          await supabase.from("notification_logs").insert({ customer_id: customerId, channel: "whatsapp", status: "sent", sent_at: new Date().toISOString(), message_content: `Payment details sent via WhatsApp` });
        }
      } catch (error: any) {
        results.failed++;
        results.errors.push(`Customer ${customerId}: ${error.message}`);
      }
    }

    return new Response(
      JSON.stringify({ success: true, results, message: `Processed ${customerIds.length}: ${results.successful} ok, ${results.failed} failed` }),
      { headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  } catch (error: any) {
    console.error("Error in bulk send:", error instanceof Error ? error.message : "unknown");
    return new Response(
      JSON.stringify({ success: false, error: error.message }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }
};

serve(handler);
