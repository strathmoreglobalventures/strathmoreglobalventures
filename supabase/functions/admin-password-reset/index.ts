import { createClient } from "npm:@supabase/supabase-js@2";
import { corsHeaders } from "npm:@supabase/supabase-js@2/cors";
import { z } from "npm:zod@3";

// Sends a password reset link for the single admin account to that account's
// own email address. The caller cannot choose the recipient.
const Body = z.object({ redirect_to: z.string().url().max(300) });
const ALLOWED_HOSTS = ["sgvnigeria.com", "www.sgvnigeria.com", "sgvnigeria.online", "www.sgvnigeria.online", "strathmoreglobalventures.lovable.app"];

const json = (b: unknown, status = 200) =>
  new Response(JSON.stringify(b), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  try {
    const parsed = Body.safeParse(await req.json().catch(() => null));
    let redirectTo = "https://sgvnigeria.com/reset-password";
    if (parsed.success) {
      const u = new URL(parsed.data.redirect_to);
      const ok = ALLOWED_HOSTS.includes(u.hostname) || u.hostname.endsWith(".lovable.app") || u.hostname === "localhost";
      if (ok && u.pathname === "/reset-password") redirectTo = `${u.origin}/reset-password`;
    }

    const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
    const { data: role } = await admin.from("user_roles").select("user_id").eq("role", "admin").limit(1).maybeSingle();
    if (!role?.user_id) return json({ error: "Unavailable" }, 500);
    const { data: u } = await admin.auth.admin.getUserById(role.user_id);
    const email = u?.user?.email;
    if (!email) return json({ error: "Unavailable" }, 500);

    const { error } = await admin.auth.resetPasswordForEmail(email, { redirectTo });
    if (error) {
      console.error("admin reset failed", error.message);
      return json({ error: "Could not send" }, 500);
    }
    const [name, domain] = email.split("@");
    return json({ success: true, masked_email: `${name.slice(0, 3)}***@${domain}` });
  } catch {
    return json({ error: "Could not send" }, 500);
  }
});
