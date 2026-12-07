import { corsHeaders } from "npm:@supabase/supabase-js@2/cors";
import { z } from "npm:zod@3";
import { createDeveloperAccessToken } from "../_shared/developer-gate-auth.ts";

const BodySchema = z.object({
  password: z.string().min(1).max(256),
});

const json = (body: Record<string, unknown>, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });

const constantTimeEqual = (left: string, right: string) => {
  const encoder = new TextEncoder();
  const leftBytes = encoder.encode(left);
  const rightBytes = encoder.encode(right);
  let difference = leftBytes.length ^ rightBytes.length;
  const maxLength = Math.max(leftBytes.length, rightBytes.length);

  for (let index = 0; index < maxLength; index += 1) {
    difference |= (leftBytes[index] ?? 0) ^ (rightBytes[index] ?? 0);
  }

  return difference === 0;
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ authorized: false, error: "Method not allowed" }, 405);

  const contentLength = Number(req.headers.get("content-length") ?? 0);
  if (contentLength > 4096) return json({ authorized: false, error: "Invalid request" }, 413);

  const parsed = BodySchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return json({ authorized: false, error: "Invalid request" }, 400);

  const masterKey = Deno.env.get("MASTER_KEY");
  if (!masterKey || masterKey.length < 16) {
    return json({ authorized: false, error: "Access unavailable" }, 503);
  }

  const authorized = constantTimeEqual(parsed.data.password, masterKey);
  if (!authorized) return json({ authorized: false }, 401);

  const accessToken = await createDeveloperAccessToken(masterKey);
  return json({ authorized: true, access_token: accessToken });
});