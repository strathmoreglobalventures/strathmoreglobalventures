import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const baseCors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-cron-secret, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
};

const deny = (status: number, error: string) =>
  new Response(JSON.stringify({ error }), {
    status,
    headers: { ...baseCors, "Content-Type": "application/json" },
  });

const serviceClient = () =>
  createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);

/** True when the request carries the service-role key (internal server-to-server calls). */
export const isServiceRoleCall = (req: Request) => {
  const token = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
  const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  return !!key && token === key;
};

/** Returns the signed-in user id, or null. */
export const getCallerUserId = async (req: Request): Promise<string | null> => {
  const authHeader = req.headers.get("Authorization");
  if (!authHeader?.startsWith("Bearer ")) return null;
  const anon = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, {
    global: { headers: { Authorization: authHeader } },
  });
  const { data, error } = await anon.auth.getUser();
  if (error || !data.user?.id) return null;
  return data.user.id;
};

/**
 * Require a signed-in admin or super_admin (or an internal service-role call).
 * Returns { userId } on success or { error: Response } on failure.
 */
export const requireAdmin = async (
  req: Request,
): Promise<{ userId: string | null; error?: undefined } | { error: Response; userId?: undefined }> => {
  if (isServiceRoleCall(req)) return { userId: null };
  const userId = await getCallerUserId(req);
  if (!userId) return { error: deny(401, "Unauthorized") };
  const { data } = await serviceClient().from("user_roles").select("role").eq("user_id", userId);
  const roles = (data ?? []).map((r: { role: string }) => r.role);
  if (!roles.includes("admin") && !roles.includes("super_admin")) {
    return { error: deny(403, "Forbidden") };
  }
  return { userId };
};

/** Validate the scheduler secret stored in the private internal_cron_secrets table. */
export const isValidCronCall = async (req: Request, name: string) => {
  const provided = req.headers.get("x-cron-secret");
  if (!provided || provided.length < 32) return false;
  const { data } = await serviceClient()
    .from("internal_cron_secrets")
    .select("secret")
    .eq("name", name)
    .maybeSingle();
  return !!data?.secret && data.secret === provided;
};

// ---------- Short-lived identity verification tokens (HMAC-SHA256) ----------
const enc = new TextEncoder();
const b64url = (buf: ArrayBuffer | Uint8Array) =>
  btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

const hmacKey = () =>
  crypto.subtle.importKey(
    "raw",
    enc.encode(Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")! + ":identity-verification"),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );

const VERIFICATION_TTL_MS = 15 * 60 * 1000;

export const signVerificationToken = async (customerId: string) => {
  const payload = `${customerId}.${Date.now() + VERIFICATION_TTL_MS}`;
  const sig = await crypto.subtle.sign("HMAC", await hmacKey(), enc.encode(payload));
  return `${b64url(enc.encode(payload))}.${b64url(sig)}`;
};

export const verifyVerificationToken = async (token: unknown, customerId: string) => {
  if (typeof token !== "string" || token.length > 512) return false;
  const [p, s] = token.split(".");
  if (!p || !s) return false;
  let payload: string;
  try {
    payload = atob(p.replace(/-/g, "+").replace(/_/g, "/"));
  } catch {
    return false;
  }
  const sig = b64url(await crypto.subtle.sign("HMAC", await hmacKey(), enc.encode(payload)));
  if (sig !== s) return false;
  const [cid, exp] = payload.split(".");
  return cid === customerId && Number(exp) > Date.now();
};

// ---------- Admin login password confirmation + audit ----------
/** Verify a password against the Admin account's login password (role "admin"). */
export const verifyAdminLoginPassword = async (password: string): Promise<boolean> => {
  if (!password || password.length > 200) return false;
  const svc = serviceClient();
  const { data: role } = await svc.from("user_roles").select("user_id").eq("role", "admin").limit(1).maybeSingle();
  if (!role?.user_id) return false;
  const { data: u } = await svc.auth.admin.getUserById(role.user_id);
  const email = u?.user?.email;
  if (!email) return false;
  const anon = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { error } = await anon.auth.signInWithPassword({ email, password });
  return !error;
};

/** Record a password-confirmed admin process in admin_password_audit_logs. */
export const logPasswordAudit = async (
  req: Request,
  actorId: string | null,
  action: string,
  success: boolean,
  details: Record<string, unknown> = {},
) => {
  try {
    const svc = serviceClient();
    let email: string | null = null;
    let role: string | null = actorId ? null : "service";
    if (actorId) {
      const [{ data: u }, { data: roles }] = await Promise.all([
        svc.auth.admin.getUserById(actorId),
        svc.from("user_roles").select("role").eq("user_id", actorId),
      ]);
      email = u?.user?.email ?? null;
      const r = (roles ?? []).map((x: { role: string }) => x.role);
      role = r.includes("super_admin") ? "super_admin" : r.includes("admin") ? "admin" : r[0] ?? null;
    }
    const ip = (req.headers.get("x-forwarded-for") || "").split(",")[0].trim() || null;
    await svc.from("admin_password_audit_logs").insert({
      actor_id: actorId,
      actor_email: email,
      actor_role: role,
      action: action.slice(0, 200),
      details,
      success,
      ip_address: ip,
      user_agent: (req.headers.get("user-agent") || "").slice(0, 400) || null,
    });
  } catch (e) {
    console.error("password audit log failed", e instanceof Error ? e.message : "unknown");
  }
};
