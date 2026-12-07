import { isValidCronCall } from "../_shared/security.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import JSZip from "https://esm.sh/jszip@3.10.1";
import { PDFDocument, StandardFonts, rgb } from "https://esm.sh/pdf-lib@1.17.1";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

const TABLES = [
  "estates",
  "streets",
  "housing_numbers",
  "customers",
  "customer_bills",
  "payment_requests",
  "advance_payment_transactions",
  "customer_dva_history",
  "deleted_customer_payments",
  "payment_notifications",
  "notification_logs",
  "bill_generation_runs",
  "property_pricing",
  "price_audit_log",
  "expenses",
  "announcements",
  "admin_messages",
  "admin_activity_logs",
  "admin_action_logs",
  "admin_sessions",
  "customer_login_logs",
  "customer_edit_logs",
  "dev_access_logs",
  "debt_snapshots",
  "profiles",
  "user_roles",
] as const;

const PAGE_SIZE = 1000;
const PDF_ROWS_PER_TABLE = 300;
const RETENTION_DAYS = 30;
const REPORT_RECIPIENTS = ["strathmoreglobalventures@gmail.com", "chigemezuemmanuel641@gmail.com"];

const csvCell = (value: unknown): string => {
  if (value === null || value === undefined) return "";
  let raw = typeof value === "object" ? JSON.stringify(value) : String(value);
  if (/^[=+\-@\t\r]/.test(raw)) raw = "'" + raw;
  return /[",\n\r]/.test(raw) ? `"${raw.replace(/"/g, '""')}"` : raw;
};

const toCsv = (rows: Record<string, unknown>[]): string => {
  if (!rows.length) return "";
  const headers = Object.keys(rows[0]);
  const lines = [headers.join(",")];
  for (const row of rows) lines.push(headers.map((h) => csvCell(row[h])).join(","));
  return lines.join("\n");
};

const sanitize = (text: string) => text.replace(/[^\x20-\x7E]/g, " ");

async function fetchTable(supabase: any, table: string): Promise<Record<string, unknown>[]> {
  const rows: Record<string, unknown>[] = [];
  let from = 0;
  // Bounded: stops as soon as a short page returns.
  for (let page = 0; page < 500; page++) {
    const { data, error } = await supabase.from(table).select("*").range(from, from + PAGE_SIZE - 1);
    if (error) throw new Error(`${table}: ${error.message}`);
    const batch = data || [];
    rows.push(...batch);
    if (batch.length < PAGE_SIZE) break;
    from += PAGE_SIZE;
  }
  return rows;
}

type Loc = { estate: string; street: string; house: string; uid: string };

const BLANK: Loc = { estate: "", street: "", house: "", uid: "" };

// Adds estate / street / house classification to every record and sorts each
// table by estate -> street -> house number -> customer id -> date.
function classifyAndOrder(tables: { name: string; rows: Record<string, unknown>[] }[]) {
  const byName = new Map(tables.map((t) => [t.name, t.rows]));
  const estates = new Map<string, string>();
  for (const r of byName.get("estates") || []) estates.set(String(r.id), String(r.name ?? ""));

  const streets = new Map<string, { name: string; estate: string }>();
  for (const r of byName.get("streets") || []) {
    streets.set(String(r.id), { name: String(r.name ?? ""), estate: estates.get(String(r.estate_id)) || "" });
  }

  const houses = new Map<string, { number: string; street: string; estate: string }>();
  for (const r of byName.get("housing_numbers") || []) {
    const s = streets.get(String(r.street_id));
    houses.set(String(r.id), { number: String(r.number ?? ""), street: s?.name || "", estate: s?.estate || "" });
  }

  const customers = new Map<string, Loc>();
  for (const r of byName.get("customers") || []) {
    const h = houses.get(String(r.housing_number_id));
    customers.set(String(r.id), {
      estate: h?.estate || "",
      street: h?.street || "",
      house: h?.number || "",
      uid: String(r.unique_id ?? ""),
    });
  }

  const locFor = (table: string, row: Record<string, unknown>): Loc => {
    if (table === "estates") return { ...BLANK, estate: String(row.name ?? "") };
    if (table === "streets") {
      const s = streets.get(String(row.id));
      return { ...BLANK, estate: s?.estate || "", street: s?.name || "" };
    }
    if (table === "housing_numbers") {
      const h = houses.get(String(row.id));
      return { ...BLANK, estate: h?.estate || "", street: h?.street || "", house: h?.number || "" };
    }
    if (table === "customers") return customers.get(String(row.id)) || BLANK;
    const cid = row.customer_id ?? row.original_customer_id;
    if (cid) return customers.get(String(cid)) || BLANK;
    return BLANK;
  };

  const houseKey = (h: string) => {
    const n = parseInt(h.replace(/\D+/g, ""), 10);
    return `${Number.isFinite(n) ? String(n).padStart(6, "0") : "999999"}|${h.toLowerCase()}`;
  };
  const dateOf = (row: Record<string, unknown>) =>
    String(row.created_at ?? row.billing_month ?? row.paid_at ?? row.expense_date ?? "");

  for (const t of tables) {
    if (!t.rows.length) continue;
    const decorated = t.rows.map((row) => {
      const loc = locFor(t.name, row);
      return {
        loc,
        row: {
          estate_name: loc.estate,
          street_name: loc.street,
          house_number: loc.house,
          customer_unique_id: loc.uid,
          ...row,
        } as Record<string, unknown>,
      };
    });
    decorated.sort((a, b) =>
      a.loc.estate.localeCompare(b.loc.estate) ||
      a.loc.street.localeCompare(b.loc.street) ||
      houseKey(a.loc.house).localeCompare(houseKey(b.loc.house)) ||
      a.loc.uid.padStart(10, "0").localeCompare(b.loc.uid.padStart(10, "0")) ||
      dateOf(a.row).localeCompare(dateOf(b.row))
    );
    t.rows = decorated.map((d) => d.row);
  }
}

async function buildPdf(
  tables: { name: string; rows: Record<string, unknown>[] }[],
  stamp: string,
): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const W = 842, H = 595, M = 36; // landscape A4

  let page = pdf.addPage([W, H]);
  let y = H - M;

  const newPage = () => { page = pdf.addPage([W, H]); y = H - M; };
  const write = (text: string, size = 9, useBold = false, indent = 0) => {
    if (y < M + 20) newPage();
    page.drawText(sanitize(text).slice(0, 190), {
      x: M + indent, y, size, font: useBold ? bold : font, color: rgb(0.1, 0.1, 0.1),
    });
    y -= size + 4;
  };

  // Cover
  page.drawText("STRATHMORE GLOBAL VENTURES", { x: M, y, size: 20, font: bold, color: rgb(0.05, 0.35, 0.2) });
  y -= 28;
  write("Full Data Backup Report", 14, true);
  write(`Generated: ${stamp}`, 10);
  write("Automated backup from the Strathmore Global Ventures payment system.", 9);
  y -= 10;
  write("Record counts", 12, true);
  let total = 0;
  for (const t of tables) {
    total += t.rows.length;
    write(`${t.name}: ${t.rows.length.toLocaleString("en-NG")} records`, 9, false, 12);
  }
  write(`Total records: ${total.toLocaleString("en-NG")}`, 10, true);

  for (const t of tables) {
    if (!t.rows.length) continue;
    newPage();
    write(t.name.toUpperCase(), 13, true);
    write(`${t.rows.length.toLocaleString("en-NG")} records`, 9);
    const headers = Object.keys(t.rows[0]);
    write(headers.join(" | "), 7, true);
    const shown = t.rows.slice(0, PDF_ROWS_PER_TABLE);
    for (const row of shown) {
      write(headers.map((h) => {
        const v = row[h];
        const s = v === null || v === undefined ? "" : typeof v === "object" ? JSON.stringify(v) : String(v);
        return s.length > 24 ? `${s.slice(0, 24)}...` : s;
      }).join(" | "), 7);
    }
    if (t.rows.length > shown.length) {
      write(`... ${(t.rows.length - shown.length).toLocaleString("en-NG")} more records — see the CSV backup for the complete data.`, 8, true);
    }
  }

  const pages = pdf.getPages();
  pages.forEach((p, i) => {
    p.drawText(`Page ${i + 1} of ${pages.length}`, { x: W - M - 80, y: 18, size: 8, font, color: rgb(0.45, 0.45, 0.45) });
  });

  return await pdf.save();
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });

  const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
  const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  const RESEND_API_KEY = Deno.env.get("RESEND_API_KEY");
  const supabase = createClient(SUPABASE_URL, SERVICE_KEY);

  let body: any = {};
  try { body = await req.json(); } catch { /* empty body allowed */ }

  const isCron = body?.source === "cron" && await isValidCronCall(req, "data-backup");
  let triggeredBy: string | null = null;

  if (!isCron) {
    const token = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
    if (!token) {
      return new Response(JSON.stringify({ error: "Unauthorized" }), { status: 401, headers: { ...corsHeaders, "Content-Type": "application/json" } });
    }
    const { data: userData, error: userErr } = await supabase.auth.getUser(token);
    if (userErr || !userData.user) {
      return new Response(JSON.stringify({ error: "Unauthorized" }), { status: 401, headers: { ...corsHeaders, "Content-Type": "application/json" } });
    }
    const { data: roleRows } = await supabase.from("user_roles").select("role").eq("user_id", userData.user.id);
    const roles = (roleRows || []).map((r: any) => r.role);
    if (!roles.includes("admin") && !roles.includes("super_admin")) {
      return new Response(JSON.stringify({ error: "Forbidden" }), { status: 403, headers: { ...corsHeaders, "Content-Type": "application/json" } });
    }
    triggeredBy = userData.user.id;
  }

  const formats: string[] = Array.isArray(body?.formats) && body.formats.length
    ? body.formats.filter((f: string) => f === "csv" || f === "pdf")
    : ["csv", "pdf"];

  const now = new Date();
  const stampIso = now.toISOString();
  const y = now.getUTCFullYear();
  const m = String(now.getUTCMonth() + 1).padStart(2, "0");
  const fileStamp = `${stampIso.slice(0, 10)}-${String(now.getUTCHours()).padStart(2, "0")}${String(now.getUTCMinutes()).padStart(2, "0")}`;
  const prefix = `${y}/${m}/backup-${fileStamp}`;

  try {
    const collected: { name: string; rows: Record<string, unknown>[] }[] = [];
    const rowCounts: Record<string, number> = {};
    for (const table of TABLES) {
      const rows = await fetchTable(supabase, table);
      collected.push({ name: table, rows });
      rowCounts[table] = rows.length;
    }
    classifyAndOrder(collected);
    const totalRows = Object.values(rowCounts).reduce((a, b) => a + b, 0);

    let csvPath: string | null = null;
    let pdfPath: string | null = null;
    let totalBytes = 0;

    if (formats.includes("csv")) {
      const zip = new JSZip();
      zip.file("README.txt", `Strathmore Global Ventures - full data backup\nGenerated: ${stampIso}\nTables: ${TABLES.length}\nTotal records: ${totalRows}\n`);
      for (const t of collected) zip.file(`${t.name}.csv`, toCsv(t.rows));
      const zipBytes: Uint8Array = await zip.generateAsync({ type: "uint8array", compression: "DEFLATE" });
      csvPath = `${prefix}.zip`;
      const { error } = await supabase.storage.from("data-backups").upload(csvPath, zipBytes, { contentType: "application/zip", upsert: true });
      if (error) throw new Error(`CSV upload: ${error.message}`);
      totalBytes += zipBytes.byteLength;
    }

    if (formats.includes("pdf")) {
      const pdfBytes = await buildPdf(collected, stampIso);
      pdfPath = `${prefix}.pdf`;
      const { error } = await supabase.storage.from("data-backups").upload(pdfPath, pdfBytes, { contentType: "application/pdf", upsert: true });
      if (error) throw new Error(`PDF upload: ${error.message}`);
      totalBytes += pdfBytes.byteLength;
    }

    const { data: runRow } = await supabase.from("backup_runs").insert({
      triggered_by: triggeredBy,
      mode: isCron ? "scheduled" : "manual",
      formats,
      csv_path: csvPath,
      pdf_path: pdfPath,
      row_counts: rowCounts,
      total_rows: totalRows,
      total_bytes: totalBytes,
      status: "success",
    }).select("id").single();

    const signed: Record<string, string | null> = { csv: null, pdf: null };
    for (const [key, path] of [["csv", csvPath], ["pdf", pdfPath]] as const) {
      if (!path) continue;
      const { data } = await supabase.storage.from("data-backups").createSignedUrl(path, 315360000);
      signed[key] = data?.signedUrl || null;
    }

    // Retention + email only on scheduled runs
    if (isCron) {
      const cutoff = new Date(now.getTime() - RETENTION_DAYS * 86400000).toISOString();
      const { data: oldRuns } = await supabase.from("backup_runs").select("id, csv_path, pdf_path").lt("created_at", cutoff);
      const stale = (oldRuns || []).flatMap((r: any) => [r.csv_path, r.pdf_path].filter(Boolean));
      if (stale.length) await supabase.storage.from("data-backups").remove(stale);
      if (oldRuns?.length) await supabase.from("backup_runs").delete().in("id", oldRuns.map((r: any) => r.id));

      if (RESEND_API_KEY) {
        const links = [
          signed.csv ? `<p><a href="${signed.csv}">Download CSV backup (ZIP)</a></p>` : "",
          signed.pdf ? `<p><a href="${signed.pdf}">Download PDF backup report</a></p>` : "",
        ].join("");
        await fetch("https://api.resend.com/emails", {
          method: "POST",
          headers: { Authorization: `Bearer ${RESEND_API_KEY}`, "Content-Type": "application/json" },
          body: JSON.stringify({
            from: "SGV Backups <bills@sgvnigeria.online>",
            to: REPORT_RECIPIENTS,
            subject: `Nightly data backup - ${stampIso.slice(0, 10)}`,
            html: `<h2>Strathmore Global Ventures - Nightly Data Backup</h2>
<p>Generated: ${stampIso}</p>
<p>Tables backed up: ${TABLES.length}<br/>Total records: ${totalRows.toLocaleString("en-NG")}<br/>Backup size: ${(totalBytes / 1048576).toFixed(2)} MB</p>
${links}
<p>Download links do not expire. You can also sign in to the dashboard Backup tab to download at any time. Records are grouped and ordered by estate, street and house number.</p>
<p>This is an automated report from the Strathmore Global Ventures payment system.</p>`,
          }),
        });
      }
    }

    return new Response(JSON.stringify({ success: true, id: runRow?.id, totalRows, totalBytes, rowCounts, urls: signed }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    await supabase.from("backup_runs").insert({
      triggered_by: triggeredBy,
      mode: isCron ? "scheduled" : "manual",
      formats,
      status: "failed",
      error: message,
    });
    return new Response(JSON.stringify({ error: message }), { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } });
  }
});
