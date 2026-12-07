import { getCallerUserId } from "../_shared/security.ts";
import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
};

/**
 * verify-payment
 * Public, lightweight endpoint customers call right after a Paystack popup closes.
 * It returns:
 *   - paystackStatus: 'success' | 'failed' | 'abandoned' | 'pending' | 'unknown'
 *   - dbStatus:        the payment_requests.status row value (or null if not found)
 *   - paidAt, amount, channel
 *
 * The client uses this to show instant confirmation without spamming fetchData()
 * once per second. Realtime + a tiny exponential backoff (500/1000/2000/4000 ms,
 * max 4 calls) is enough — usually the first call already returns success.
 */
serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    if (req.method !== "POST") {
      return json({ error: "Method not allowed" }, 405);
    }

    const { reference } = (await req.json().catch(() => ({}))) as {
      reference?: string;
    };

    if (!reference || typeof reference !== "string" || reference.length < 4 || reference.length > 200) {
      return json({ error: "Invalid reference" }, 400);
    }

    const paystackKey = Deno.env.get("PAYSTACK_SECRET_KEY");
    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

    if (!paystackKey) {
      return json({ error: "Payment provider not configured" }, 500);
    }

    const callerId = await getCallerUserId(req);
    if (!callerId) return json({ error: "Unauthorized" }, 401);

    const supabase = createClient(supabaseUrl, serviceKey);

    // 1. Look up our local payment_requests row (cheap, single index hit)
    const { data: pr } = await supabase
      .from("payment_requests")
      .select("id, status, amount, paid_at, customer_id")
      .eq("paystack_reference", reference)
      .maybeSingle();

    if (!pr) return json({ error: "Payment not found" }, 404);
    {
      const [{ data: owner }, { data: roleRows }] = await Promise.all([
        supabase.from("customers").select("user_id").eq("id", pr.customer_id).maybeSingle(),
        supabase.from("user_roles").select("role").eq("user_id", callerId),
      ]);
      const roles = (roleRows ?? []).map((r: { role: string }) => r.role);
      const privileged = roles.includes("admin") || roles.includes("super_admin");
      if (!privileged && owner?.user_id !== callerId) return json({ error: "Forbidden" }, 403);
    }

    // 2. Ask Paystack — single GET, ~150ms — for the authoritative status
    let paystackStatus: "success" | "failed" | "abandoned" | "pending" | "unknown" = "unknown";
    let paystackChannel: string | null = null;
    let paystackPaidAt: string | null = null;
    let paystackAmount: number | null = null;

    try {
      const res = await fetch(
        `https://api.paystack.co/transaction/verify/${encodeURIComponent(reference)}`,
        { headers: { Authorization: `Bearer ${paystackKey}` } },
      );
      if (res.ok) {
        const body = await res.json();
        const s = body?.data?.status;
        if (s === "success" || s === "failed" || s === "abandoned" || s === "pending") {
          paystackStatus = s;
        }
        paystackChannel = body?.data?.channel ?? null;
        paystackPaidAt = body?.data?.paid_at ?? null;
        paystackAmount = typeof body?.data?.amount === "number" ? body.data.amount / 100 : null;
      }
    } catch (err) {
      console.warn("Paystack verify failed:", err);
    }

    return json({
      reference,
      paystackStatus,
      dbStatus: pr?.status ?? null,
      paidAt: pr?.paid_at ?? paystackPaidAt,
      amount: pr?.amount ?? paystackAmount,
      channel: paystackChannel,
      // Customer-facing label so the dashboard can show progressive status:
      //   'verified'  → bank confirms (Paystack success)
      //   'recorded'  → our webhook has finalized the row
      //   'pending'   → still waiting
      //   'failed'    → Paystack reported failure
      label:
        pr?.status === "paid"
          ? "recorded"
          : paystackStatus === "success"
            ? "verified"
            : paystackStatus === "failed" || paystackStatus === "abandoned"
              ? "failed"
              : "pending",
    });
  } catch (err) {
    console.error("verify-payment error:", err);
    return json({ error: "Internal error" }, 500);
  }
});

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}
