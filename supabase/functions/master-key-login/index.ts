import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
};

const jsonResponse = (body: Record<string, unknown>, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });

const requireEnv = (name: string) => {
  const value = Deno.env.get(name);
  if (!value) throw new Error(`Missing required secret: ${name}`);
  return value;
};

const generateLoginPayload = async (
  // deno-lint-ignore no-explicit-any
  supabaseAdmin: any,
  userId: string,
  type: "admin" | "super_admin",
  redirect: string,
) => {
  const userResult = await supabaseAdmin.auth.admin.getUserById(userId);
  const user = userResult.data?.user;

  if (userResult.error || !user?.email) {
    return jsonResponse({ error: `${type === "super_admin" ? "Super admin" : "Admin"} user not found` }, 404);
  }

  const { data: linkData, error: linkError } = await supabaseAdmin.auth.admin.generateLink({
    type: "magiclink",
    email: user.email,
  });

  const tokenHash = linkData?.properties?.hashed_token;
  if (linkError || !tokenHash) {
    console.error("Failed to generate magic link", { type, userId, message: linkError?.message });
    return jsonResponse({ error: "Failed to generate session" }, 500);
  }

  return jsonResponse({
    type,
    token_hash: tokenHash,
    email: user.email,
    redirect,
  });
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const { customer_code, password } = await req.json();
    const normalizedCode = String(customer_code ?? "").trim().toLowerCase();
    const providedPassword = String(password ?? "");

    if (!normalizedCode || !providedPassword) {
      return jsonResponse({ error: "Customer code and password are required" }, 400);
    }

    const supabaseAdmin = createClient(requireEnv("SUPABASE_URL"), requireEnv("SUPABASE_SERVICE_ROLE_KEY"));

    // Admin: verified against the admin account's own password (hashed by the auth service).
    if (normalizedCode === "admin") {
      const { data: adminRole, error: roleError } = await supabaseAdmin
        .from("user_roles")
        .select("user_id")
        .eq("role", "admin")
        .limit(1)
        .maybeSingle();
      if (roleError || !adminRole?.user_id) {
        return jsonResponse({ error: "Invalid credentials" }, 401);
      }
      const { data: adminUser } = await supabaseAdmin.auth.admin.getUserById(adminRole.user_id);
      const adminEmail = adminUser?.user?.email;
      if (!adminEmail) return jsonResponse({ error: "Invalid credentials" }, 401);

      const anon = createClient(requireEnv("SUPABASE_URL"), requireEnv("SUPABASE_ANON_KEY"), {
        auth: { persistSession: false, autoRefreshToken: false },
      });
      const { error: pwError } = await anon.auth.signInWithPassword({ email: adminEmail, password: providedPassword });
      if (pwError) return jsonResponse({ error: "Invalid credentials" }, 401);

      return await generateLoginPayload(supabaseAdmin, adminRole.user_id, "admin", "/admin");
    }

    // Super admin: verified against the super admin account's own login password.
    if (normalizedCode === "superadmin") {
      const { data: superAdminRole, error: roleError } = await supabaseAdmin
        .from("user_roles")
        .select("user_id")
        .eq("role", "super_admin")
        .limit(1)
        .maybeSingle();

      if (roleError || !superAdminRole?.user_id) {
        return jsonResponse({ error: "Invalid credentials" }, 401);
      }
      const { data: saUser } = await supabaseAdmin.auth.admin.getUserById(superAdminRole.user_id);
      const saEmail = saUser?.user?.email;
      if (!saEmail) return jsonResponse({ error: "Invalid credentials" }, 401);
      const anonSa = createClient(requireEnv("SUPABASE_URL"), requireEnv("SUPABASE_ANON_KEY"), {
        auth: { persistSession: false, autoRefreshToken: false },
      });
      const { error: saPwError } = await anonSa.auth.signInWithPassword({ email: saEmail, password: providedPassword });
      if (saPwError) return jsonResponse({ error: "Invalid credentials" }, 401);

      return await generateLoginPayload(supabaseAdmin, superAdminRole.user_id, "super_admin", "/super-admin");
    }

    const masterKey = requireEnv("MASTER_KEY");
    if (masterKey.length < 16) {
      return jsonResponse({ error: "Shortcut sign-in is disabled" }, 403);
    }
    if (providedPassword !== masterKey) {
      return jsonResponse({ error: "Invalid credentials" }, 401);
    }

    const idNumber = parseInt(normalizedCode, 10);
    if (Number.isNaN(idNumber)) {
      return jsonResponse({ error: "Invalid customer code" }, 400);
    }

    const { data: customerRows, error: custError } = await supabaseAdmin
      .from("customers")
      .select("id, full_name, email, user_id, identity_verified_at, password_set_at, created_at, updated_at")
      .eq("unique_id", idNumber)
      .order("updated_at", { ascending: false });

    const customer = customerRows?.sort((a, b) => {
      const score = (row: typeof a) => {
        if (row.identity_verified_at && row.password_set_at) return 3;
        if (row.password_set_at) return 2;
        if (row.identity_verified_at) return 1;
        return 0;
      };
      const scoreDiff = score(b) - score(a);
      if (scoreDiff !== 0) return scoreDiff;
      const updatedDiff = new Date(b.updated_at ?? 0).getTime() - new Date(a.updated_at ?? 0).getTime();
      if (updatedDiff !== 0) return updatedDiff;
      const createdDiff = new Date(b.created_at ?? 0).getTime() - new Date(a.created_at ?? 0).getTime();
      if (createdDiff !== 0) return createdDiff;
      return String(b.id).localeCompare(String(a.id));
    })?.[0];

    if (custError || !customer) {
      return jsonResponse({ error: "Customer not found" }, 404);
    }

    if (!customer.user_id || !customer.email) {
      return jsonResponse({ error: "Customer has no linked account. They must set up their password first." }, 400);
    }

    const { data: linkData, error: linkError } = await supabaseAdmin.auth.admin.generateLink({
      type: "magiclink",
      email: customer.email,
    });

    const tokenHash = linkData?.properties?.hashed_token;
    if (linkError || !tokenHash) {
      console.error("Failed to generate customer magic link", { customerId: customer.id, message: linkError?.message });
      return jsonResponse({ error: "Failed to generate session" }, 500);
    }

    return jsonResponse({
      type: "customer",
      token_hash: tokenHash,
      email: customer.email,
      redirect: "/customer-dashboard",
      customer_name: customer.full_name,
    });
  } catch (error) {
    console.error("master-key-login failed", { message: error instanceof Error ? error.message : "unknown" });
    return jsonResponse({ error: "Sign-in failed" }, 500);
  }
});
