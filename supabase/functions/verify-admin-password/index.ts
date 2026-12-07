import { requireAdmin, verifyAdminLoginPassword, logPasswordAudit } from "../_shared/security.ts";
import { corsHeaders } from "npm:@supabase/supabase-js@2/cors";
import { z } from "npm:zod@3";

const Body = z.object({
  password: z.string().min(1).max(200),
  action: z.string().min(1).max(200),
  details: z.record(z.unknown()).optional(),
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
    const { password, action, details } = parsed.data;
    const ok = await verifyAdminLoginPassword(password);
    // Cap details size to keep logs bounded.
    const raw = details ?? {};
    const safeDetails = JSON.stringify(raw).length > 4000 ? { truncated: true } : raw;
    await logPasswordAudit(req, auth.userId ?? null, action, ok, safeDetails);
    if (!ok) return json({ success: false, error: "Incorrect password" }, 401);
    return json({ success: true });
  } catch {
    return json({ success: false, error: "Verification failed" }, 500);
  }
});
