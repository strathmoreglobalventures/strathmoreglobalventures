import { createClient } from "npm:@supabase/supabase-js@2";
import { corsHeaders } from "npm:@supabase/supabase-js@2/cors";
import { z } from "npm:zod@3";
import { verifyDeveloperAccessToken } from "../_shared/developer-gate-auth.ts";

const BodySchema = z.object({
  access_token: z.string().min(1).max(256),
  is_locked: z.boolean(),
  message: z.string().trim().min(1).max(1000),
}).strict();

const json = (body: Record<string, unknown>, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  const contentLength = Number(req.headers.get("content-length") ?? 0);
  if (contentLength > 4096) return json({ error: "Invalid request" }, 413);

  const parsed = BodySchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return json({ error: "Invalid request" }, 400);

  const masterKey = Deno.env.get("MASTER_KEY");
  if (!masterKey || masterKey.length < 16) {
    return json({ error: "Access unavailable" }, 503);
  }
  if (!await verifyDeveloperAccessToken(masterKey, parsed.data.access_token)) {
    return json({ error: "Invalid developer access" }, 401);
  }

  const projectUrl = Deno.env.get("SUPABASE_URL");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!projectUrl || !serviceRoleKey) {
    return json({ error: "Control service unavailable" }, 503);
  }

  const serviceClient = createClient(projectUrl, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  const { data, error } = await serviceClient
    .from("developer_gate_settings")
    .update({
      is_locked: parsed.data.is_locked,
      message: parsed.data.message,
      updated_at: new Date().toISOString(),
    })
    .eq("id", 1)
    .select("id, is_locked, message, updated_at")
    .single();

  if (error || !data) {
    return json({ error: "Could not update admin access status" }, 500);
  }

  return json({ success: true, settings: data });
});