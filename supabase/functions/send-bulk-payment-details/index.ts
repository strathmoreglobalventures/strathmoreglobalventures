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

    const results = { successful: 0, failed: 0, stoppedQuota: false, errors: [] as string[] };

    for (const customerId of customerIds) {
      try {
        const { data: customer, error: customerError } = await supabase
          .from("customers")
          .select(`*, housing_numbers (number, streets (name, estates (name)))`)
          .eq("id", customerId)
          .single();

        if (customerError || !customer) {
          results.failed++;
          results.errors.push(`Customer ${customerId}: Not found`);
          continue;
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

        const displayName = customer.full_name || "Valued Customer";

        const { data: propertySpaces } = await supabase
          .from("customer_property_spaces")
          .select("category, property_type, units_occupied")
          .eq("customer_id", customerId);

        const { data: chargeData } = await supabase
          .rpc('get_customer_monthly_charge', { p_customer_id: customerId });
        const formattedCharge = chargeData ? `₦${Number(chargeData).toLocaleString()}` : 'Standard Rate';

        if (method === "email") {
          if (!customer.email) {
            results.failed++;
            results.errors.push(`${customer.unique_id}: No email address`);
            await supabase.from("notification_logs").insert({ customer_id: customerId, channel: "email", status: "failed", error_message: "No email address" });
            continue;
          }
          if (!customer.paystack_dva_account_number) {
            results.failed++;
            results.errors.push(`${customer.unique_id}: No virtual account`);
            await supabase.from("notification_logs").insert({ customer_id: customerId, channel: "email", status: "failed", error_message: "No virtual account" });
            continue;
          }

          // Check if quota allows sending another email today
          const allowed = await canSendEmail(supabase, 1);
          if (!allowed) {
            results.stoppedQuota = true;
            results.failed++;
            results.errors.push(`${customer.unique_id}: Daily 100 email limit reached. Stopped batch.`);
            await supabase.from("notification_logs").insert({
              customer_id: customerId,
              channel: "email",
              status: "failed",
              error_message: "Daily 100 email limit reached",
            });
            break; // Stop remaining iterations when provider daily limit is reached
          }

          const dvaBaseName = (customer.paystack_dva_account_name || customer.full_name || displayName).toUpperCase();
          const dvaDisplayName = dvaBaseName.startsWith("STRATHMOREGLO/")
            ? dvaBaseName
            : `STRATHMOREGLO/${dvaBaseName.replace(/^STRATHMOREGLO\/?/i, "").trim()}`;

          const emailHtml = `<!DOCTYPE html>
          <html lang="en"><head><meta charset="utf-8"><title>Payment Details</title></head>
          <body style="margin:0;padding:0;background-color:#f1f5f0;font-family:'Segoe UI',Roboto,Arial,sans-serif;">
            <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color:#f1f5f0;padding:24px 12px;">
              <tr><td align="center">
                <table role="presentation" width="580" cellpadding="0" cellspacing="0" style="max-width:580px;width:100%;border-collapse:collapse;">
                  <tr><td style="background-color:#fff;padding:20px 24px;border-radius:12px 12px 0 0;text-align:center;">
                    <table role="presentation" cellpadding="0" cellspacing="0" style="margin:0 auto;"><tr>
                      <td style="padding:0 10px;"><img src="${STORAGE_BASE}/sgv-logo.jpg" alt="SGV" width="40" height="40" style="border-radius:50%;display:block;" /></td>
                      <td style="padding:0 10px;"><img src="${STORAGE_BASE}/lawma-logo.png" alt="LAWMA" height="44" style="height:44px;display:block;" /></td>
                      <td style="padding:0 10px;"><img src="${STORAGE_BASE}/lagos-coat-of-arms.png" alt="Lagos" height="44" style="height:44px;display:block;" /></td>
                    </tr></table>
                  </td></tr>
                  <tr><td style="background:linear-gradient(135deg,#16a34a,#15803d);padding:18px 24px;text-align:center;">
                    <h1 style="margin:0;color:#fff;font-size:18px;">Your Waste Management Payment Details</h1>
                  </td></tr>
                  <tr><td style="background-color:#fff;padding:24px 20px;">
                    <p style="margin:0 0 12px;font-size:14px;color:#374151;">Dear <strong>${displayName}</strong>,</p>
                    <div style="background-color:#f0fdf4;border-radius:8px;border-left:4px solid #22c55e;padding:14px;margin:0 0 14px;">
                      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="font-size:13px;">
                        <tr><td style="padding:3px 0;color:#6b7280;width:40%;">Customer ID:</td><td style="font-weight:bold;color:#166534;">${customer.unique_id}</td></tr>
                        <tr><td style="padding:3px 0;color:#6b7280;">Address:</td><td style="font-weight:600;color:#374151;">${fullAddress}</td></tr>
                        <tr><td style="padding:3px 0;color:#6b7280;">Account Name:</td><td style="font-weight:bold;color:#166534;">${dvaDisplayName}</td></tr>
                        <tr><td style="padding:3px 0;color:#6b7280;">Account Number:</td><td style="font-weight:bold;font-family:monospace;font-size:16px;color:#15803d;">${customer.paystack_dva_account_number}</td></tr>
                        <tr><td style="padding:3px 0;color:#6b7280;">Bank:</td><td style="font-weight:bold;">${customer.paystack_dva_bank_name || 'Wema Bank'}</td></tr>
                        <tr><td style="padding:3px 0;color:#6b7280;">Monthly Charge:</td><td style="font-weight:bold;font-size:15px;color:#15803d;">${formattedCharge}</td></tr>
                      </table>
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

            // Atomically record usage count
            await recordEmailUsage(supabase, 1);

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

          const propertyText = propertySpaces && propertySpaces.length > 0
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
      JSON.stringify({
        success: true,
        results,
        message: `Processed ${customerIds.length}: ${results.successful} ok, ${results.failed} failed${results.stoppedQuota ? " (stopped: daily email quota reached)" : ""}`,
      }),
      { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  } catch (error: any) {
    console.error("Error in send-bulk-payment-details:", error);
    return new Response(
      JSON.stringify({ success: false, error: error.message }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }
};

serve(handler);
