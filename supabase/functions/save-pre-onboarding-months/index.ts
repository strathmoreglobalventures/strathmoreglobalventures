import { requireAdmin, verifyAdminLoginPassword, logPasswordAudit } from "../_shared/security.ts";
import { createClient } from "npm:@supabase/supabase-js@2";
import { corsHeaders } from "npm:@supabase/supabase-js@2/cors";
import { z } from "npm:zod@3";

const Body = z.object({
  customerId: z.string().uuid(),
  months: z.array(z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/)).max(240),
  password: z.string().min(1).max(200),
});

const json = (b: unknown, status = 200) =>
  new Response(JSON.stringify(b), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  try {
    const auth = await requireAdmin(req);
    if (auth.error) return auth.error;

    const parsed = Body.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return json({ success: false, error: "Invalid request" }, 400);
    const { customerId, months, password } = parsed.data;

    const pwOk = await verifyAdminLoginPassword(password);
    await logPasswordAudit(req, auth.userId ?? null, "Save pre-onboarding paid months", pwOk, { customer_id: customerId, months });
    if (!pwOk) return json({ success: false, error: "Incorrect password" }, 401);

    const supabase = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
    const unique = Array.from(new Set(months)).sort();
    const { error } = await supabase.from("customers").update({ pre_onboarding_paid_months: unique }).eq("id", customerId);
    if (error) return json({ success: false, error: "Failed to save" }, 500);
    return json({ success: true });
  } catch {
    return json({ success: false, error: "Failed to save" }, 500);
  }
});
