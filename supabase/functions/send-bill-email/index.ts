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

const emailWrapper = (content: string) => `<!DOCTYPE html>
<html lang="en" xmlns="http://www.w3.org/1999/xhtml" xmlns:v="urn:schemas-microsoft-com:vml" xmlns:o="urn:schemas-microsoft-com:office:office">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <meta http-equiv="X-UA-Compatible" content="IE=edge">
  <meta name="x-apple-disable-message-reformatting">
  <meta name="format-detection" content="telephone=no,address=no,email=no,date=no,url=no">
  <title>SGV Waste Management</title>
  <!--[if mso]><noscript><xml><o:OfficeDocumentSettings><o:PixelsPerInch>96</o:PixelsPerInch></o:OfficeDocumentSettings></xml></noscript><![endif]-->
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
<tr><td style="background-color:#ffffff;padding:20px 24px;border-radius:12px 12px 0 0;text-align:center;">
  <table role="presentation" cellpadding="0" cellspacing="0" style="margin:0 auto;"><tr>
    <td style="padding:0 10px;" valign="middle"><img src="${STORAGE_BASE}/sgv-logo.jpg" alt="SGV" width="44" height="44" style="width:44px;height:44px;border-radius:50%;display:block;" /></td>
    <td style="padding:0 10px;" valign="middle"><img src="${STORAGE_BASE}/lawma-logo.png" alt="LAWMA" width="auto" height="48" style="height:48px;width:auto;display:block;" /></td>
    <td style="padding:0 10px;" valign="middle"><img src="${STORAGE_BASE}/lagos-coat-of-arms.png" alt="Lagos State" width="auto" height="48" style="height:48px;width:auto;display:block;" /></td>
  </tr></table>
</td></tr>`;

const emailFooter = `
<!-- Footer -->
<tr><td style="text-align:center;padding:20px 24px;background-color:#ffffff;border-radius:0 0 12px 12px;border-top:1px solid #e5e7eb;">
  <img src="${STORAGE_BASE}/sgv-logo.jpg" alt="SGV" width="32" height="32" style="width:32px;height:32px;border-radius:50%;display:inline-block;" />
  <p style="margin:8px 0 0;font-size:12px;color:#6b7280;font-weight:600;">Strathmore Global Ventures</p>
  <p style="margin:4px 0 0;font-size:11px;color:#9ca3af;">93 Yaya Abatan Street, Ogba, Ikeja, Lagos</p>
  <p style="margin:4px 0 0;font-size:11px;color:#9ca3af;">08060799568, 08023123672 &middot; 08023123672</p>
  <p style="margin:6px 0 0;font-size:10px;color:#b0b5bc;">&copy; ${new Date().getFullYear()} SGV &middot; In partnership with LAWMA &middot; Keeping Lagos Clean</p>
</td></tr>`;

interface BillEmailRequest {
  customerId: string;
  billId?: string;
  includeArrears?: boolean;
  paymentUrl?: string;
}

interface CustomerBill {
  id: string;
  billing_month: string;
  amount: number;
  status: string;
  paid_amount: number;
  due_date: string;
}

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
        { status: 429, headers: { "Content-Type": "application/json", ...corsHeaders } }
      );
    }

    const { customerId, billId, includeArrears = true, paymentUrl }: BillEmailRequest = await req.json();

    const { data: customer, error: customerError } = await supabase
      .from("customers")
      .select("*, housing_numbers!inner(number, streets!inner(name, estates!inner(name)))")
      .eq("id", customerId)
      .single();

    if (customerError || !customer) throw new Error("Customer not found");
    if (!customer.email) throw new Error("Customer has no email address");

    const housing: any = (customer as any).housing_numbers;
    const streetObj: any = housing?.streets;
    const estateObj: any = streetObj?.estates;
    const customerAddress = housing
      ? `No ${housing.number}${streetObj?.name ? `, ${streetObj.name} street` : ""}${estateObj?.name ? `, ${estateObj.name} estate` : ""}`
      : "";

    let billsQuery = supabase
      .from("customer_bills")
      .select("*")
      .eq("customer_id", customerId)
      .order("billing_month", { ascending: false });

    if (billId) billsQuery = billsQuery.eq("id", billId);

    const { data: bills, error: billsError } = await billsQuery;
    if (billsError) throw new Error("Failed to fetch bills");

    const typedBills = bills as CustomerBill[];
    const unpaidBills = typedBills.filter(b => b.status !== "paid");
    const currentBill = billId ? typedBills.find(b => b.id === billId) : unpaidBills[0];
    const totalOutstanding = unpaidBills.reduce((sum, b) => sum + (b.amount - b.paid_amount), 0);
    const currentMonth = new Date().toISOString().slice(0, 7);
    const arrearsBills = unpaidBills.filter(b => b.billing_month < `${currentMonth}-01`);
    const totalArrears = arrearsBills.reduce((sum, b) => sum + (b.amount - b.paid_amount), 0);

    const formatDate = (d: string) => new Date(d).toLocaleDateString("en-NG", { year: "numeric", month: "long", day: "numeric" });
    const formatMonth = (d: string) => new Date(d).toLocaleDateString("en-NG", { year: "numeric", month: "long" });

    const paystackPaymentUrl = paymentUrl || `https://paystack.com/pay/lawma-${customer.unique_id}`;

    let arrearsSection = "";
    if (includeArrears && arrearsBills.length > 0) {
      arrearsSection = `
        <div style="margin-top:20px;padding:16px;background-color:#fef2f2;border-radius:8px;border-left:4px solid #ef4444;">
          <h3 style="margin:0 0 10px;color:#dc2626;font-size:15px;">Outstanding Arrears: ₦${totalArrears.toLocaleString()}</h3>
          <p style="margin:0 0 10px;color:#7f1d1d;font-size:13px;">${arrearsBills.length} overdue bill(s). Please settle to avoid service interruption.</p>
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;font-size:13px;">
            <tr style="background-color:#fee2e2;"><th style="padding:6px 8px;text-align:left;">Month</th><th style="padding:6px 8px;text-align:right;">Balance</th></tr>
            ${arrearsBills.map(b => `<tr><td style="padding:6px 8px;border-bottom:1px solid #fecaca;">${formatMonth(b.billing_month)}</td><td style="padding:6px 8px;border-bottom:1px solid #fecaca;text-align:right;">₦${(b.amount - b.paid_amount).toLocaleString()}</td></tr>`).join("")}
          </table>
        </div>`;
    }

    const formatDvaName = (name: string | null | undefined, fullName: string): string => {
      const base = (name || fullName || "").toUpperCase();
      if (base.startsWith("STRATHMOREGLO/")) return base;
      const cleaned = base.replace(/^STRATHMOREGLO\/?/i, "").trim();
      return `STRATHMOREGLO/${cleaned}`;
    };

    let dvaSection = "";
    if (customer.paystack_dva_account_number) {
      const dvaDisplayName = formatDvaName(customer.paystack_dva_account_name, customer.full_name);
      dvaSection = `
        <div style="margin-top:20px;padding:16px;background-color:#f0fdf4;border-radius:8px;border-left:4px solid #22c55e;">
          <h3 style="margin:0 0 10px;color:#166534;font-size:15px;">Option A — Pay via Dedicated Account</h3>
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="font-size:13px;">
            <tr><td style="padding:4px 0;color:#6b7280;width:40%;">Bank:</td><td style="font-weight:bold;">${customer.paystack_dva_bank_name}</td></tr>
            <tr><td style="padding:4px 0;color:#6b7280;">Account No:</td><td style="font-weight:bold;font-family:monospace;font-size:16px;">${customer.paystack_dva_account_number}</td></tr>
            <tr><td style="padding:4px 0;color:#6b7280;">Account Name:</td><td style="font-weight:bold;">${dvaDisplayName}</td></tr>
          </table>
          <p style="margin:10px 0 0;font-size:12px;color:#15803d;">Transfers are <strong>automatically recorded</strong> — no proof of payment needed.</p>
        </div>`;
    }

    const content = `
      ${logoHeader}
      <!-- Header -->
      <tr><td style="background:linear-gradient(135deg,#16a34a 0%,#15803d 100%);padding:20px 24px;text-align:center;">
        <h1 style="margin:0;color:#fff;font-size:20px;line-height:1.3;">Waste Disposal Bill Invoice</h1>
        <p style="margin:6px 0 0;color:rgba(255,255,255,0.85);font-size:13px;">Lagos Waste Management Authority</p>
      </td></tr>
      <!-- Body -->
      <tr><td style="background-color:#ffffff;padding:24px 20px;" class="pad-mobile">
        <p style="margin:0 0 14px;font-size:15px;color:#374151;">Dear <strong>${customer.full_name}</strong>,</p>
        <p style="margin:0 0 6px;font-size:13px;color:#6b7280;">Customer ID: <strong>${customer.unique_id.toString().padStart(5, "0")}</strong></p>
        ${customerAddress ? `<p style="margin:0 0 18px;font-size:13px;color:#6b7280;">Address: <strong>${customerAddress}</strong></p>` : ""}

        ${currentBill ? `
          <div style="background-color:#f8fafc;padding:16px;border-radius:8px;margin-bottom:16px;">
            <h2 style="margin:0 0 10px;color:#1f2937;font-size:15px;">Bill for ${formatMonth(currentBill.billing_month)}</h2>
            <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;font-size:13px;">
              <tr style="background-color:#e5e7eb;">
                <th style="padding:8px;text-align:left;">Month</th>
                <th style="padding:8px;text-align:right;">Amount</th>
                <th style="padding:8px;text-align:right;">Balance</th>
              </tr>
              <tr>
                <td style="padding:8px;border-bottom:1px solid #e2e8f0;">${formatMonth(currentBill.billing_month)}</td>
                <td style="padding:8px;border-bottom:1px solid #e2e8f0;text-align:right;">₦${currentBill.amount.toLocaleString()}</td>
                <td style="padding:8px;border-bottom:1px solid #e2e8f0;text-align:right;font-weight:bold;">₦${(currentBill.amount - currentBill.paid_amount).toLocaleString()}</td>
              </tr>
            </table>
            <p style="margin:6px 0 0;font-size:12px;color:#6b7280;">Due: ${formatDate(currentBill.due_date)}</p>
          </div>
        ` : ""}
        
        <div style="background-color:#fef3c7;padding:16px;border-radius:8px;text-align:center;margin-bottom:16px;">
          <p style="margin:0 0 4px;font-size:12px;color:#92400e;text-transform:uppercase;letter-spacing:0.5px;">Total Amount Due</p>
          <p style="margin:0;font-size:28px;font-weight:800;color:#b45309;">₦${(totalOutstanding + 200).toLocaleString()}</p>
          <p style="margin:4px 0 0;font-size:10px;color:#92400e;"><em>(Includes ₦200 transaction processing fee)</em></p>
        </div>
        
        ${arrearsSection}
        ${dvaSection}
        
        <!-- Option B: Online -->
        <div style="margin-top:20px;padding:16px;background-color:#eff6ff;border-radius:8px;border-left:4px solid #3b82f6;">
          <h3 style="margin:0 0 8px;color:#1e40af;font-size:15px;">Option B — Pay Online via Our Website</h3>
          <p style="margin:0;font-size:13px;color:#374151;line-height:1.5;">
            Visit <a href="https://sgvnigeria.com" style="color:#1e40af;font-weight:bold;text-decoration:underline;">sgvnigeria.com</a>, log in with your Customer ID, and pay securely. View <strong>payment history</strong>, download <strong>receipts</strong>, and generate <strong>account statements</strong>.
          </p>
        </div>

        <!-- Pay Button -->
        <div style="text-align:center;margin-top:20px;">
          <a href="${paystackPaymentUrl}" style="display:inline-block;background:linear-gradient(135deg,#16a34a,#15803d);color:#fff;text-decoration:none;padding:14px 36px;border-radius:8px;font-weight:700;font-size:15px;mso-padding-alt:14px 36px;">Pay Now Online</a>
        </div>

        <div style="margin-top:16px;padding:10px 14px;background-color:#fefce8;border:1px solid #fde68a;border-radius:6px;font-size:11px;color:#92400e;text-align:center;">
          <strong>Please pay as soon as possible to avoid service disruption.</strong>
        </div>
        
        <p style="margin:18px 0 0;font-size:11px;color:#9ca3af;text-align:center;">Questions? Visit <a href="https://sgvnigeria.com" style="color:#9ca3af;text-decoration:underline;">sgvnigeria.com</a> or call 08060799568, 08023123672</p>
      </td></tr>
      ${emailFooter}`;

    const emailHtml = emailWrapper(content);

    const emailResponse = await resend.emails.send({
      from: "SGV Waste Management <bills@sgvnigeria.online>",
      reply_to: "bills@sgvnigeria.online",
      to: [customer.email],
      subject: `Bill Invoice - ${currentBill ? formatMonth(currentBill.billing_month) : "Outstanding Balance"} | SGV`,
      html: emailHtml,
      headers: {
        "List-Unsubscribe": "<mailto:bills@sgvnigeria.online?subject=unsubscribe>",
        "X-Entity-Ref-ID": `bill-${customerId}-${Date.now()}`,
      },
      tags: [{ name: "category", value: "bill-invoice" }],
    });

    console.log("Email sent:", emailResponse);

    // Atomically increment quota counter
    await recordEmailUsage(supabase, 1);

    await supabase.from("notification_logs").insert({
      customer_id: customerId,
      channel: "email",
      status: "sent",
      message_content: `Bill invoice sent - Total due: ₦${totalOutstanding.toLocaleString()}`,
      sent_at: new Date().toISOString(),
    });

    return new Response(
      JSON.stringify({ success: true, message: "Bill email sent successfully", emailResponse, totalOutstanding, totalArrears }),
      { status: 200, headers: { "Content-Type": "application/json", ...corsHeaders } }
    );
  } catch (error: any) {
    console.error("Error in send-bill-email:", error);
    return new Response(
      JSON.stringify({ success: false, error: error.message }),
      { status: 500, headers: { "Content-Type": "application/json", ...corsHeaders } }
    );
  }
};

serve(handler);
