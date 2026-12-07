import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

export const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
};

type CustomerRecord = {
  id: string;
  unique_id?: number | null;
  user_id: string | null;
  identity_verified_at?: string | null;
  password_set_at?: string | null;
  created_at?: string | null;
  updated_at?: string | null;
};

const getSortableTimestamp = (value?: string | null) => {
  if (!value) return 0;
  const timestamp = new Date(value).getTime();
  return Number.isNaN(timestamp) ? 0 : timestamp;
};

export const selectBestLinkedCustomerRecord = <T extends CustomerRecord>(customers: T[] | null | undefined) => {
  if (!customers?.length) return null;

  return [...customers].sort((a, b) => {
    const onboardingScoreA = Number(Boolean(a.identity_verified_at && a.password_set_at));
    const onboardingScoreB = Number(Boolean(b.identity_verified_at && b.password_set_at));
    if (onboardingScoreA !== onboardingScoreB) return onboardingScoreB - onboardingScoreA;

    const passwordScoreA = Number(Boolean(a.password_set_at));
    const passwordScoreB = Number(Boolean(b.password_set_at));
    if (passwordScoreA !== passwordScoreB) return passwordScoreB - passwordScoreA;

    const verificationScoreA = Number(Boolean(a.identity_verified_at));
    const verificationScoreB = Number(Boolean(b.identity_verified_at));
    if (verificationScoreA !== verificationScoreB) return verificationScoreB - verificationScoreA;

    const updatedDiff = getSortableTimestamp(b.updated_at) - getSortableTimestamp(a.updated_at);
    if (updatedDiff !== 0) return updatedDiff;

    const createdDiff = getSortableTimestamp(b.created_at) - getSortableTimestamp(a.created_at);
    if (createdDiff !== 0) return createdDiff;

    return String(b.id ?? "").localeCompare(String(a.id ?? ""));
  })[0];
};

export const createAdminClient = () =>
  createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);

export type OwnershipError = { error: Response; userId?: undefined; customer?: undefined; supabaseAdmin?: undefined };
// deno-lint-ignore no-explicit-any
export type OwnershipSuccess = { userId: string; customer: CustomerRecord; supabaseAdmin: any; error?: undefined };
export type OwnershipResult = OwnershipError | OwnershipSuccess;

export const getAuthenticatedUser = async (req: Request) => {
  const authHeader = req.headers.get("Authorization");
  if (!authHeader?.startsWith("Bearer ")) {
    return { error: new Response(JSON.stringify({ error: "Unauthorized" }), { status: 401, headers: { ...corsHeaders, "Content-Type": "application/json" } }) };
  }

  const anonClient = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, {
    global: { headers: { Authorization: authHeader } },
  });

  const { data: { user }, error } = await anonClient.auth.getUser();
  if (error || !user?.id) {
    console.error("Auth error:", error?.message);
    return { error: new Response(JSON.stringify({ error: "Unauthorized" }), { status: 401, headers: { ...corsHeaders, "Content-Type": "application/json" } }) };
  }

  return { userId: user.id };
};

const getUserRoles = async (userId: string) => {
  const supabaseAdmin = createAdminClient();
  const { data, error } = await supabaseAdmin
    .from("user_roles")
    .select("role")
    .eq("user_id", userId);

  if (error) {
    throw new Error("Failed to resolve user roles");
  }

  return new Set((data ?? []).map(({ role }) => role));
};

export const resolveOwnedCustomer = async (req: Request, requestedCustomerId?: string | null): Promise<OwnershipResult> => {
  const auth = await getAuthenticatedUser(req);
  if (auth.error || !auth.userId) return { error: auth.error! } as OwnershipError;

  const supabaseAdmin = createAdminClient();

  try {
    const roles = await getUserRoles(auth.userId);
    const isPrivileged = roles.has("admin") || roles.has("super_admin");

    if (isPrivileged && requestedCustomerId) {
      const { data: requestedCustomer, error: requestedCustomerError } = await supabaseAdmin
        .from("customers")
        .select("id, unique_id, user_id, identity_verified_at, password_set_at, created_at, updated_at")
        .eq("id", requestedCustomerId)
        .maybeSingle();

      if (requestedCustomerError) {
        return {
          error: new Response(JSON.stringify({ error: "Failed to resolve customer ownership" }), {
            status: 500,
            headers: { ...corsHeaders, "Content-Type": "application/json" },
          }),
        };
      }

      if (!requestedCustomer) {
        return {
          error: new Response(JSON.stringify({ error: "Customer account not found" }), {
            status: 404,
            headers: { ...corsHeaders, "Content-Type": "application/json" },
          }),
        };
      }

      return { userId: auth.userId, customer: requestedCustomer as CustomerRecord, supabaseAdmin };
    }
  } catch (_error) {
    return {
      error: new Response(JSON.stringify({ error: "Failed to resolve customer ownership" }), {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      }),
    };
  }

  const { data: customerRows, error } = await supabaseAdmin
    .from("customers")
    .select("id, unique_id, user_id, identity_verified_at, password_set_at, created_at, updated_at")
    .eq("user_id", auth.userId)
    .order("updated_at", { ascending: false });

  if (error) {
    return {
      error: new Response(JSON.stringify({ error: "Failed to resolve customer ownership" }), {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      }),
    };
  }

  const resolvedCustomer = selectBestLinkedCustomerRecord(customerRows as CustomerRecord[] | null | undefined);
  if (!resolvedCustomer) {
    return {
      error: new Response(JSON.stringify({ error: "Customer account not found" }), {
        status: 404,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      }),
    };
  }

  if (requestedCustomerId && requestedCustomerId !== resolvedCustomer.id) {
    return {
      error: new Response(JSON.stringify({ error: "Forbidden" }), {
        status: 403,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      }),
    };
  }

  return { userId: auth.userId, customer: resolvedCustomer, supabaseAdmin };
};
