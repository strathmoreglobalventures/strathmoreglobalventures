import { requireAdmin } from "../_shared/security.ts";
import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { Resend } from "https://esm.sh/resend@2.0.0";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
};

const STORAGE_BASE = "https://nllkahqtlghehndclpjw.supabase.co/storage/v1/object/public/email-assets";

const emailWrapper = (content: string) => `<!DOCTYPE html>
<html lang="en" xmlns="http://www.w3.org/1999/xhtml" xmlns:v="urn:schemas-microsoft-com:vml" xmlns:o="urn:schemas-microsoft-com:office:office">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <meta http-equiv="X-UA-Compatible" content="IE=edge">
  <meta name="x-apple-disable-message-reformatting">
  <meta name="format-detection" content="telephone=no,address=no,email=no,date=no,url=no">
  <title>SGV Waste Management</title>
  <style>
    *{margin:0;padding:0}
    body,table,td,a{-webkit-text-size-adjust:100%;-ms-text-size-adjust:100%}
    table,td{mso-table-lspace:0;mso-table-rspace:0}
    img{-ms-interpolation-mode:bicubic;border:0;height:auto;line-height:100%;outline:none;text-decoration:none}
    @media only screen and (max-width:620px){
      .email-container{width:100%!important;max-width:100%!important}
      .fluid{max-width:100%!important;height:auto!important}
      .stack-column{display:block!important;width:100%!important}
      .pad-mobile{padding-left:16px!important;padding-right:16px!important}
    }
  </style>
</head>
<body style="margin:0;padding:0;word-spacing:normal;background-color:#f1f5f0;font-family:'Segoe UI',Roboto,'Helvetica Neue',Arial,sans-serif;">
  <div role="article" aria-roledescription="email" lang="en" style="text-size-adjust:100%;-webkit-text-size-adjust:100%;-ms-text-size-adjust:100%;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color:#f1f5f0;">
      <tr><td align="center" style="padding:24px 12px;">
        <table role="presentation" class="email-container" width="580" cellpadding="0" cellspacing="0" style="max-width:580px;width:100%;border-collapse:collapse;">
          ${content}
        </table>
      </td></tr>
    </table>
  </div>
</body>
</html>`;

const logoHeader = `
<!-- Logo Bar -->
<tr><td style="background-color:#ffffff;padding:20px 24px 16px;border-radius:12px 12px 0 0;text-align:center;">
  <table role="presentation" cellpadding="0" cellspacing="0" style="margin:0 auto;"><tr>
    <td style="padding:0 10px;" valign="middle">
      <img src="${STORAGE_BASE}/sgv-logo.jpg" alt="SGV Logo" width="44" height="44" style="width:44px;height:44px;border-radius:50%;display:block;" />
    </td>
    <td style="padding:0 10px;" valign="middle">
      <img src="${STORAGE_BASE}/lawma-logo.png" alt="LAWMA Logo" height="48" style="height:48px;width:auto;display:block;" />
    </td>
    <td style="padding:0 10px;" valign="middle">
      <img src="${STORAGE_BASE}/lagos-coat-of-arms.png" alt="Lagos State Coat of Arms" height="48" style="height:48px;width:auto;display:block;" />
    </td>
  </tr></table>
</td></tr>`;

const emailFooter = `
<!-- Footer -->
<tr><td style="text-align:center;padding:18px 24px;background-color:#ffffff;border-radius:0 0 12px 12px;border-top:1px solid #e5e7eb;">
  <img src="${STORAGE_BASE}/sgv-logo.jpg" alt="SGV" width="28" height="28" style="width:28px;height:28px;border-radius:50%;display:inline-block;vertical-align:middle;" />
  <p style="margin:8px 0 2px;font-size:12px;color:#6b7280;font-weight:600;">Strathmore Global Ventures</p>
  <p style="margin:0;font-size:11px;color:#9ca3af;">Waste Management Services &middot; In partnership with LAWMA</p>
  <p style="margin:6px 0 0;font-size:10px;color:#d1d5db;">&copy; ${new Date().getFullYear()} SGV. All rights reserved.</p>
</td></tr>`;

const formatMonth = (dateStr: string) => {
  return new Date(dateStr).toLocaleDateString("en-NG", { year: "numeric", month: "long" });
};

const formatDate = (dateStr: string) => {
  return new Date(dateStr).toLocaleDateString("en-NG", { year: "numeric", month: "long", day: "numeric" });
};

const PROCESSING_FEE = 200;

const handler = async (req: Request): Promise<Response> => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });

  try {
    const auth = await requireAdmin(req);
    if (auth.error) return auth.error;

    const resendApiKey = Deno.env.get("RESEND_API_KEY");
    if (!resendApiKey) throw new Error("RESEND_API_KEY is not configured");

    const resend = new Resend(resendApiKey);
    const supabase = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);

    const { customerId, includeArrears = true, paymentUrl } = await req.json();
    if (!customerId) throw new Error("customerId is required");

    const { data: customer, error: customerError } = await supabase
      .from("customers")
      .select("id, full_name, email, unique_id, paystack_dva_account_number, paystack_dva_bank_name, paystack_dva_account_name, housing_numbers!inner(number, streets!inner(name, estates!inner(name)))")
      .eq("id", customerId)
      .single();

    if (customerError || !customer) throw new Error("Customer not found");
    if (!customer.email) throw new Error("Customer has no email address");

    const { data: bills, error: billsError } = await supabase
      .from("customer_bills")
      .select("*")
      .eq("customer_id", customerId)
      .order("billing_month", { ascending: true });

    if (billsError) throw billsError;

    const currentBill = bills?.find((b) => b.status === "pending" || b.status === "partial");
    const arrearsBills = includeArrears ? bills?.filter((b) => b.status !== "paid" && b.id !== currentBill?.id) || [] : [];
    const totalArrears = arrearsBills.reduce((sum, b) => sum + (Number(b.amount) - Number(b.paid_amount)), 0);

    const currentAmount = currentBill ? Number(currentBill.amount) - Number(currentBill.paid_amount) : 0;
    const totalWithFee = currentAmount + totalArrears + PROCESSING_FEE;

    const housing = (customer as any).housing_numbers;
    const street = housing?.streets;
    const estate = street?.estates;
    const address = housing ? `No ${housing.number}, ${street?.name || ""} street, ${estate?.name || ""} estate` : "";

    let arrearsHtml = "";
    if (arrearsBills.length > 0) {
      arrearsHtml = `
        <div style="margin-top:20px;padding:16px;background-color:#fef2f2;border-radius:8px;border-left:4px solid #ef4444;">
          <h3 style="margin:0 0 10px;color:#dc2626;font-size:15px;">Outstanding Arrears: \u20a6${totalArrears.toLocaleString()}</h3>
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;font-size:13px;">
            <tr style="background-color:#fee2e2;">
              <th style="padding:6px 8px;text-align:left;">Month</th>
              <th style="padding:6px 8px;text-align:right;">Balance</th>
            </tr>
            ${arrearsBills.map((b) => `<tr><td style="padding:6px 8px;border-bottom:1px solid #fecaca;">${formatMonth(b.billing_month)}</td><td style="padding:6px 8px;border-bottom:1px solid #fecaca;text-align:right;">\u20a6${(Number(b.amount) - Number(b.paid_amount)).toLocaleString()}</td></tr>`).join("")}
          </table>
        </div>`;
    }

    let dvaHtml = "";
    if (customer.paystack_dva_account_number) {
      const dvaName = (customer.paystack_dva_account_name || customer.full_name || "").toUpperCase();
      const dvaDisplay = dvaName.startsWith("STRATHMOREGLO/") ? dvaName : `STRATHMOREGLO/${dvaName.replace(/^STRATHMOREGLO\/?/i, "").trim()}`;

      dvaHtml = `
        <div style="margin-top:20px;padding:16px;background-color:#f0fdf4;border-radius:8px;border-left:4px solid #22c55e;">
          <h3 style="margin:0 0 10px;color:#166534;font-size:15px;">Dedicated Bank Account</h3>
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="font-size:14px;">
            <tr><td style="padding:4px 0;color:#6b7280;">Bank:</td><td style="font-weight:bold;">${customer.paystack_dva_bank_name}</td></tr>
            <tr><td style="padding:4px 0;color:#6b7280;">Account Number:</td><td style="font-weight:bold;font-size:18px;letter-spacing:1px;font-family:monospace;">${customer.paystack_dva_account_number}</td></tr>
            <tr><td style="padding:4px 0;color:#6b7280;">Account Name:</td><td style="font-weight:bold;">${dvaDisplay}</td></tr>
          </table>
        </div>`;
    }

    const payButtonHtml = paymentUrl ? `
      <div style="text-align:center;margin:24px 0;">
        <a href="${paymentUrl}" style="display:inline-block;padding:14px 32px;background:linear-gradient(135deg,#16a34a,#15803d);color:#ffffff;text-decoration:none;border-radius:8px;font-weight:bold;font-size:15px;">Pay Now Online</a>
      </div>` : "";

    const content = `
      ${logoHeader}
      <tr><td style="background:linear-gradient(135deg,#16a34a,#15803d);padding:24px;text-align:center;">
        <h1 style="margin:0;color:#ffffff;font-size:22px;letter-spacing:-0.3px;">Waste Disposal Bill Invoice</h1>
        <p style="margin:8px 0 0;color:rgba(255,255,255,0.85);font-size:13px;">Strathmore Global Ventures</p>
      </td></tr>
      <tr><td style="background-color:#ffffff;padding:28px 24px;" class="pad-mobile">
        <p style="margin:0 0 16px;font-size:15px;color:#374151;">Dear <strong>${customer.full_name}</strong>,</p>
        <p style="margin:0 0 6px;font-size:13px;color:#6b7280;">Customer ID: <strong>${customer.unique_id.toString().padStart(5, "0")}</strong></p>
        ${address ? `<p style="margin:0 0 20px;font-size:13px;color:#6b7280;">Address: <strong>${address}</strong></p>` : ""}

        <div style="background-color:#f8fafc;padding:16px;border-radius:8px;margin-bottom:16px;">
          <h2 style="margin:0 0 12px;color:#1f2937;font-size:16px;">Current Bill: ${currentBill ? formatMonth(currentBill.billing_month) : "N/A"}</h2>
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;font-size:13px;">
            <tr style="background-color:#e5e7eb;"><th style="padding:8px 10px;text-align:left;">Description</th><th style="padding:8px 10px;text-align:right;">Amount</th></tr>
            <tr><td style="padding:8px 10px;border-bottom:1px solid #e2e8f0;">Monthly Charge</td><td style="padding:8px 10px;border-bottom:1px solid #e2e8f0;text-align:right;font-weight:bold;">\u20a6${currentAmount.toLocaleString()}</td></tr>
            ${totalArrears > 0 ? `<tr><td style="padding:8px 10px;border-bottom:1px solid #e2e8f0;color:#dc2626;">Net Arrears</td><td style="padding:8px 10px;border-bottom:1px solid #e2e8f0;text-align:right;font-weight:bold;color:#dc2626;">\u20a6${totalArrears.toLocaleString()}</td></tr>` : ""}
            <tr><td style="padding:8px 10px;border-bottom:1px solid #e2e8f0;color:#6b7280;font-size:12px;">Transaction Processing Fee</td><td style="padding:8px 10px;border-bottom:1px solid #e2e8f0;text-align:right;font-size:12px;">\u20a6${PROCESSING_FEE.toLocaleString()}</td></tr>
          </table>
        </div>

        <div style="background-color:#fef3c7;padding:16px;border-radius:8px;text-align:center;margin-bottom:16px;">
          <p style="margin:0 0 4px;font-size:12px;color:#92400e;text-transform:uppercase;letter-spacing:0.5px;">Total Amount Due</p>
          <p style="margin:0;font-size:28px;font-weight:800;color:#b45309;">\u20a6${totalWithFee.toLocaleString()}</p>
          <p style="margin:4px 0 0;font-size:11px;color:#92400e;"><em>(Includes \u20a6${PROCESSING_FEE.toLocaleString()} transaction processing fee)</em></p>
          ${currentBill?.due_date ? `<p style="margin:6px 0 0;font-size:12px;color:#92400e;">Due Date: ${formatDate(currentBill.due_date)}</p>` : ""}
        </div>

        ${arrearsHtml}
        ${dvaHtml}
        ${payButtonHtml}

        <p style="margin:18px 0 0;font-size:11px;color:#9ca3af;text-align:center;">Questions? Visit <a href="https://sgvnigeria.com" style="color:#9ca3af;text-decoration:underline;">sgvnigeria.com</a> or call 08060799568, 08023123672</p>
      </td></tr>
      ${emailFooter}`;

    const emailHtml = emailWrapper(content);

    const fromEmail = Deno.env.get("RESEND_FROM_EMAIL") || "SGV Waste Management <bills@sgvnigeria.com>";
    const replyToEmail = Deno.env.get("RESEND_REPLY_TO") || "strathmoreglobalventures@gmail.com";

    const emailResponse = await resend.emails.send({
      from: fromEmail,
      reply_to: replyToEmail,
      to: [customer.email],
      subject: `Bill Invoice - ${currentBill ? formatMonth(currentBill.billing_month) : "Outstanding Balance"} | SGV`,
      html: emailHtml,
      headers: {
        "List-Unsubscribe": "<mailto:bills@sgvnigeria.com?subject=unsubscribe>",
        "X-Entity-Ref-ID": `bill-${customerId}-${Date.now()}`,
      },
      tags: [{ name: "category", value: "bill-invoice" }],
    });

    await supabase.from("notification_logs").insert({
      customer_id: customerId,
      channel: "email",
      status: "sent",
      message_content: `Bill invoice sent - Total due: \u20a6${totalWithFee.toLocaleString()}`,
      sent_at: new Date().toISOString(),
    });

    return new Response(JSON.stringify({ success: true, emailId: emailResponse.data?.id }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (error: any) {
    console.error("Error in send-bill-email:", error);
    return new Response(
      JSON.stringify({ error: error.message }),
      { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }
};

serve(handler);
