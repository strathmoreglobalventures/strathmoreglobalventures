import { isValidCronCall } from "../_shared/security.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

const PROCESSING_FEE = 200;
const DEFAULT_RECIPIENTS = [

  "adekoyejofafunmi25@yahoo.com",
];

const formatNaira = (n: number) =>
  `NGN ${Math.round(n).toLocaleString("en-NG")}`;

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
    const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const RESEND_API_KEY = Deno.env.get("RESEND_API_KEY");

    const supabase = createClient(SUPABASE_URL, SERVICE_KEY);

    let body: any = {};
    try { body = await req.json(); } catch { /* empty */ }
    const isCronRequest = body?.source === 'cron' && await isValidCronCall(req, 'revenue-report');

    if (!isCronRequest) {
      const authHeader = req.headers.get("Authorization") || "";
      const token = authHeader.replace(/^Bearer\s+/i, "");
      if (!token) {
        return new Response(JSON.stringify({ error: "Unauthorized" }), {
          status: 401, headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
      const { data: userData, error: userErr } = await supabase.auth.getUser(token);
      if (userErr || !userData.user) {
        return new Response(JSON.stringify({ error: "Unauthorized" }), {
          status: 401, headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
      const { data: roleRows } = await supabase
        .from("user_roles")
        .select("role")
        .eq("user_id", userData.user.id);
      const roles = (roleRows || []).map((r: any) => r.role);
      if (!roles.includes("admin") && !roles.includes("super_admin")) {
        return new Response(JSON.stringify({ error: "Forbidden" }), {
          status: 403, headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
    }

    const requestedRecipients = Array.isArray(body?.recipients)
      ? body.recipients
      : body?.recipient
        ? [body.recipient]
        : DEFAULT_RECIPIENTS;
    const recipients = [...new Set(requestedRecipients.filter((value: unknown): value is string => typeof value === 'string' && value.trim().length > 0))];

    // Pull all paid payments (paginated to avoid 1000 row cap)
    type Row = { amount: number; created_at: string; paid_at: string | null };
    const all: Row[] = [];
    const pageSize = 1000;
    let from = 0;
    while (true) {
      const { data, error } = await supabase
        .from("payment_requests")
        .select("amount, created_at, paid_at")
        .eq("status", "paid")
        .order("created_at", { ascending: false })
        .range(from, from + pageSize - 1);
      if (error) throw error;
      if (!data || data.length === 0) break;
      all.push(...(data as Row[]));
      if (data.length < pageSize) break;
      from += pageSize;
    }

    const now = new Date();
    const startOfDay = new Date(now); startOfDay.setHours(0, 0, 0, 0);
    const startOfWeek = new Date(startOfDay);
    // Week starts Monday
    const dow = (startOfDay.getDay() + 6) % 7;
    startOfWeek.setDate(startOfDay.getDate() - dow);
    const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);

    let allTime = 0, monthSum = 0, weekSum = 0, daySum = 0;
    let allCount = 0, monthCount = 0, weekCount = 0, dayCount = 0;

    for (const r of all) {
      const when = new Date(r.paid_at || r.created_at);
      const gross = Number(r.amount) + PROCESSING_FEE;
      allTime += gross; allCount++;
      if (when >= startOfMonth) { monthSum += gross; monthCount++; }
      if (when >= startOfWeek) { weekSum += gross; weekCount++; }
      if (when >= startOfDay) { daySum += gross; dayCount++; }
    }

    const generatedAt = now.toLocaleString("en-NG", { timeZone: "Africa/Lagos" });

    const html = `
      <div style="font-family:Arial,Helvetica,sans-serif;color:#111;max-width:640px;margin:0 auto;padding:24px;">
        <h1 style="margin:0 0 4px;font-size:22px;color:#0f3460;">Strathmore Global Ventures</h1>
        <p style="margin:0 0 20px;color:#555;font-size:13px;">Revenue Report</p>
        <p style="margin:0 0 20px;color:#555;font-size:13px;">This is an automated report from Strathmore Global Ventures payment system.</p>

        <table style="width:100%;border-collapse:collapse;font-size:14px;">
          <tbody>
            <tr style="background:#f7f9fc;">
              <td style="padding:12px;border:1px solid #e3e8ef;"><strong>All-time Revenue</strong></td>
              <td style="padding:12px;border:1px solid #e3e8ef;text-align:right;">${formatNaira(allTime)}</td>
              <td style="padding:12px;border:1px solid #e3e8ef;text-align:right;color:#666;">${allCount} payments</td>
            </tr>
            <tr>
              <td style="padding:12px;border:1px solid #e3e8ef;"><strong>This Month</strong></td>
              <td style="padding:12px;border:1px solid #e3e8ef;text-align:right;">${formatNaira(monthSum)}</td>
              <td style="padding:12px;border:1px solid #e3e8ef;text-align:right;color:#666;">${monthCount} payments</td>
            </tr>
            <tr style="background:#f7f9fc;">
              <td style="padding:12px;border:1px solid #e3e8ef;"><strong>This Week</strong></td>
              <td style="padding:12px;border:1px solid #e3e8ef;text-align:right;">${formatNaira(weekSum)}</td>
              <td style="padding:12px;border:1px solid #e3e8ef;text-align:right;color:#666;">${weekCount} payments</td>
            </tr>
            <tr>
              <td style="padding:12px;border:1px solid #e3e8ef;"><strong>Today</strong></td>
              <td style="padding:12px;border:1px solid #e3e8ef;text-align:right;">${formatNaira(daySum)}</td>
              <td style="padding:12px;border:1px solid #e3e8ef;text-align:right;color:#666;">${dayCount} payments</td>
            </tr>
          </tbody>
        </table>

        <p style="margin-top:16px;font-size:12px;color:#666;">
          Amounts shown are gross revenue inclusive of the NGN 200 transaction fee per payment.
        </p>
        <p style="margin-top:4px;font-size:12px;color:#666;">
          Generated on ${generatedAt} (Africa/Lagos).
        </p>
      </div>
    `;

    if (!RESEND_API_KEY) {
      return new Response(JSON.stringify({ error: "Email service not configured" }), {
        status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const sendRes = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${RESEND_API_KEY}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: "Strathmore Global Ventures <bills@sgvnigeria.online>",
        to: recipients,
        subject: `Revenue Report — ${formatNaira(allTime)} all-time`,
        html,
      }),
    });

    if (!sendRes.ok) {
      const errText = await sendRes.text();
      return new Response(JSON.stringify({ error: `Email send failed: ${errText}` }), {
        status: 502, headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    return new Response(JSON.stringify({
      success: true,
      recipients,
      totals: {
        all_time: allTime, month: monthSum, week: weekSum, day: daySum,
        counts: { all_time: allCount, month: monthCount, week: weekCount, day: dayCount },
      },
    }), { headers: { ...corsHeaders, "Content-Type": "application/json" } });
  } catch (err: any) {
    return new Response(JSON.stringify({ error: err?.message || "Unknown error" }), {
      status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
