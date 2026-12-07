import { isValidCronCall, requireAdmin } from "../_shared/security.ts";
// Send Monthly Expense Report — triggered daily by pg_cron at 23:57.
// Only actually sends the email when today is the last day of the month.
// Report goes to the super admin (via user_roles) plus a default fallback recipient.

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

const FALLBACK_RECIPIENT = "adekoyejofafunmi25@yahoo.com";
const TZ = "Africa/Lagos";
const PROCESSING_FEE = 200;

const formatNaira = (n: number) => `NGN ${Math.round(n).toLocaleString("en-NG")}`;

// Compute today's date parts in Africa/Lagos, then compare to month length.
function isLastDayOfMonthLagos(now = new Date()) {
  const fmt = new Intl.DateTimeFormat("en-CA", {
    timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit",
  });
  const parts = fmt.formatToParts(now).reduce<Record<string, string>>((acc, p) => {
    if (p.type !== "literal") acc[p.type] = p.value; return acc;
  }, {});
  const year = Number(parts.year);
  const month = Number(parts.month);
  const day = Number(parts.day);
  // Day 0 of next month = last day of this month
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return { isLast: day === lastDay, year, month, day, lastDay };
}

function monthRangeIso(year: number, month: number) {
  // month is 1-12; return [startIso, endIso] as UTC-ish bounds covering Lagos month.
  const start = `${year}-${String(month).padStart(2, "0")}-01T00:00:00+01:00`;
  const nextMonth = month === 12 ? { y: year + 1, m: 1 } : { y: year, m: month + 1 };
  const end = `${nextMonth.y}-${String(nextMonth.m).padStart(2, "0")}-01T00:00:00+01:00`;
  return { start, end };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });

  try {
    const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
    const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const RESEND_API_KEY = Deno.env.get("RESEND_API_KEY");
    const supabase = createClient(SUPABASE_URL, SERVICE_KEY);

    let body: Record<string, unknown> = {};
    try { body = await req.json(); } catch { /* ignore */ }
    const isCron = await isValidCronCall(req, "expense-report");
    if (!isCron) {
      const auth = await requireAdmin(req);
      if (auth.error) return auth.error;
    }
    const force = !isCron && body?.force === true;

    const { isLast, year, month, day, lastDay } = isLastDayOfMonthLagos();
    if (!isLast && !force) {
      return new Response(JSON.stringify({
        skipped: true, reason: "not_last_day_of_month", day, lastDay, year, month,
      }), { headers: { ...corsHeaders, "Content-Type": "application/json" } });
    }

    const { start, end } = monthRangeIso(year, month);

    // Payments (revenue) for the month
    type PayRow = { amount: number; paid_at: string | null };
    const payments: PayRow[] = [];
    let from = 0; const size = 1000;
    while (true) {
      const { data, error } = await supabase
        .from("payment_requests")
        .select("amount, paid_at")
        .eq("status", "paid")
        .gte("paid_at", start).lt("paid_at", end)
        .range(from, from + size - 1);
      if (error) throw error;
      if (!data || data.length === 0) break;
      payments.push(...(data as PayRow[]));
      if (data.length < size) break;
      from += size;
    }
    const revenue = payments.reduce((s, r) => s + Number(r.amount || 0), 0);
    const paymentsCount = payments.length;
    const feesCollected = paymentsCount * PROCESSING_FEE;

    // Expenses for the month
    type ExpRow = { id: string; amount: number; expense_date: string; narration: string; receipt_url: string | null };
    const { data: expData, error: expErr } = await supabase
      .from("expenses")
      .select("id, amount, expense_date, narration, receipt_url")
      .gte("expense_date", `${year}-${String(month).padStart(2, "0")}-01`)
      .lt("expense_date", (() => {
        const nm = month === 12 ? { y: year + 1, m: 1 } : { y: year, m: month + 1 };
        return `${nm.y}-${String(nm.m).padStart(2, "0")}-01`;
      })())
      .order("expense_date", { ascending: true });
    if (expErr) throw expErr;
    const expenses = (expData || []) as ExpRow[];
    const totalExpenses = expenses.reduce((s, e) => s + Number(e.amount || 0), 0);
    const profit = revenue - totalExpenses;

    // Recipients: every super_admin's email + fallback
    const { data: roleRows } = await supabase
      .from("user_roles")
      .select("user_id, role")
      .eq("role", "super_admin");
    const superAdminIds = (roleRows || []).map((r: any) => r.user_id);
    const recipients = new Set<string>([FALLBACK_RECIPIENT]);
    for (const uid of superAdminIds) {
      try {
        const { data: userRes } = await (supabase.auth as any).admin.getUserById(uid);
        const email = userRes?.user?.email;
        if (email) recipients.add(email);
      } catch { /* ignore individual failure */ }
    }

    if (!RESEND_API_KEY) {
      return new Response(JSON.stringify({ error: "Email service not configured" }), {
        status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const monthName = new Date(Date.UTC(year, month - 1, 1)).toLocaleString("en-US", { month: "long" });
    const rows = expenses.map((e) => `
      <tr>
        <td style="padding:8px;border-bottom:1px solid #eee;font-family:system-ui,sans-serif;font-size:13px;">${e.expense_date}</td>
        <td style="padding:8px;border-bottom:1px solid #eee;font-family:system-ui,sans-serif;font-size:13px;">${(e.narration || "").replace(/</g, "&lt;")}</td>
        <td style="padding:8px;border-bottom:1px solid #eee;font-family:system-ui,sans-serif;font-size:13px;text-align:right;">${formatNaira(Number(e.amount || 0))}</td>
        <td style="padding:8px;border-bottom:1px solid #eee;font-family:system-ui,sans-serif;font-size:13px;">${e.receipt_url ? `<a href="${e.receipt_url}" style="color:#059669;">View</a>` : "-"}</td>
      </tr>`).join("");

    const html = `
      <div style="font-family:system-ui,-apple-system,Segoe UI,sans-serif;max-width:720px;margin:0 auto;padding:24px;color:#111;">
        <h2 style="margin:0 0 4px;">Monthly Profit & Expense Report</h2>
        <p style="margin:0 0 20px;color:#555;font-size:13px;">${monthName} ${year} (Africa/Lagos)</p>

        <table style="width:100%;border-collapse:collapse;margin-bottom:20px;">
          <tr>
            <td style="padding:10px;background:#f4f6f8;border-radius:6px;">
              <div style="font-size:11px;color:#777;text-transform:uppercase;letter-spacing:.05em;">Payments</div>
              <div style="font-size:20px;font-weight:700;color:#0f172a;">${formatNaira(revenue)}</div>
              <div style="font-size:11px;color:#888;">${paymentsCount} paid, fees ${formatNaira(feesCollected)}</div>
            </td>
            <td style="width:12px;"></td>
            <td style="padding:10px;background:#fdecec;border-radius:6px;">
              <div style="font-size:11px;color:#777;text-transform:uppercase;letter-spacing:.05em;">Expenses</div>
              <div style="font-size:20px;font-weight:700;color:#b91c1c;">${formatNaira(totalExpenses)}</div>
              <div style="font-size:11px;color:#888;">${expenses.length} entries</div>
            </td>
            <td style="width:12px;"></td>
            <td style="padding:10px;background:${profit >= 0 ? "#e8f7ee" : "#fdecec"};border-radius:6px;">
              <div style="font-size:11px;color:#777;text-transform:uppercase;letter-spacing:.05em;">Profit</div>
              <div style="font-size:20px;font-weight:700;color:${profit >= 0 ? "#047857" : "#b91c1c"};">${formatNaira(profit)}</div>
              <div style="font-size:11px;color:#888;">Payments − Expenses</div>
            </td>
          </tr>
        </table>

        <h3 style="margin:0 0 8px;font-size:14px;">Expense Details</h3>
        ${expenses.length === 0 ? '<p style="color:#666;font-size:13px;">No expenses recorded this month.</p>' : `
        <table style="width:100%;border-collapse:collapse;">
          <thead>
            <tr>
              <th style="text-align:left;padding:8px;border-bottom:2px solid #ddd;font-size:12px;color:#555;">Date</th>
              <th style="text-align:left;padding:8px;border-bottom:2px solid #ddd;font-size:12px;color:#555;">Narration</th>
              <th style="text-align:right;padding:8px;border-bottom:2px solid #ddd;font-size:12px;color:#555;">Amount</th>
              <th style="text-align:left;padding:8px;border-bottom:2px solid #ddd;font-size:12px;color:#555;">Receipt</th>
            </tr>
          </thead>
          <tbody>${rows}</tbody>
        </table>`}

        <p style="margin-top:24px;font-size:12px;color:#888;">
          Automatically generated on the last day of ${monthName} ${year}.
        </p>
      </div>
    `;

    const sendRes = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${RESEND_API_KEY}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: "Strathmore Global Ventures <bills@sgvnigeria.online>",
        to: Array.from(recipients),
        subject: `Monthly Report — ${monthName} ${year} — Profit ${formatNaira(profit)}`,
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
      month: `${year}-${String(month).padStart(2, "0")}`,
      recipients: Array.from(recipients),
      totals: { revenue, expenses: totalExpenses, profit, paymentsCount, expensesCount: expenses.length },
    }), { headers: { ...corsHeaders, "Content-Type": "application/json" } });
  } catch (err: any) {
    return new Response(JSON.stringify({ error: err?.message || "Unknown error" }), {
      status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
