import { requireAdmin } from "../_shared/security.ts";
import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
};

interface CustomerBill {
  id: string;
  billing_month: string;
  amount: number;
  status: string;
  paid_amount: number;
  due_date: string;
  customer_id: string;
}

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const __auth = await requireAdmin(req);
    if (__auth.error) return __auth.error;
    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const supabaseKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const supabase = createClient(supabaseUrl, supabaseKey);

    const body = await req.json();
    const { mode, message, billingMonth, runId } = body;

    // ============ ANNOUNCEMENT MODE ============
    if (mode === "announcement" && message) {
      // Fetch all customers with WhatsApp or mobile numbers
      const { data: customers, error: custError } = await supabase
        .from("customers")
        .select("id, full_name, unique_id, whatsapp_number, mobile_number");

      if (custError) throw custError;

      let messagesSent = 0;
      let messagesFailed = 0;
      const errors: string[] = [];

      for (const customer of (customers || [])) {
        const whatsappNumber = customer.whatsapp_number || customer.mobile_number;
        if (!whatsappNumber) {
          messagesFailed++;
          errors.push(`${customer.full_name} (${customer.unique_id}): No WhatsApp/phone number`);
          continue;
        }

        try {
          // Format the announcement with header
          const fullMessage = `📢 *ANNOUNCEMENT*\n*Strathmore Global Ventures*\n*LAWMA Waste Management*\n\nDear ${customer.full_name},\nCustomer ID: ${customer.unique_id.toString().padStart(5, "0")}\n\n${message}\n\nFor enquiries: 08060799568, 08023123672\nVisit: sgvnigeria.com`;

          // Log WhatsApp notification
          await supabase.from("notification_logs").insert({
            customer_id: customer.id,
            channel: "whatsapp",
            status: "sent",
            message_content: fullMessage,
            sent_at: new Date().toISOString(),
          });

          messagesSent++;
        } catch (err) {
          messagesFailed++;
          errors.push(`${customer.full_name}: ${err instanceof Error ? err.message : "Unknown error"}`);

          try { await supabase.from("notification_logs").insert({
            customer_id: customer.id,
            channel: "whatsapp",
            status: "failed",
            message_content: `Failed to send announcement`,
            error_message: err instanceof Error ? err.message : "Unknown error",
          }); } catch (_) {}
        }
      }

      console.log(`WhatsApp announcement: ${messagesSent} sent, ${messagesFailed} failed`);

      return new Response(
        JSON.stringify({ success: true, messagesSent, messagesFailed, errors: errors.length > 0 ? errors : undefined }),
        { status: 200, headers: { "Content-Type": "application/json", ...corsHeaders } }
      );
    }

    // ============ BILL NOTIFICATION MODE ============
    if (!billingMonth) throw new Error("billingMonth is required");

    const billingDate = `${billingMonth}-01`;

    const { data: bills, error: billsError } = await supabase
      .from("customer_bills")
      .select("*")
      .eq("billing_month", billingDate)
      .neq("status", "paid");

    if (billsError) throw billsError;

    const { data: customers, error: custError } = await supabase
      .from("customers")
      .select("id, full_name, unique_id, whatsapp_number, mobile_number, paystack_dva_account_number, paystack_dva_bank_name, paystack_dva_account_name, housing_numbers!inner(number, streets!inner(name, estates!inner(name)))");

    if (custError) throw custError;

    const customerMap = new Map(customers?.map(c => [c.id, c]) || []);


    const { data: allUnpaidBills } = await supabase
      .from("customer_bills")
      .select("*")
      .neq("status", "paid");

    const allBillsTyped = (allUnpaidBills || []) as CustomerBill[];

    let messagesSent = 0;
    let messagesFailed = 0;
    const errors: string[] = [];

    const formatMonth = (d: string) => {
      const date = new Date(d);
      return date.toLocaleDateString("en-NG", { year: "numeric", month: "long" });
    };

    for (const bill of (bills || []) as CustomerBill[]) {
      const customer = customerMap.get(bill.customer_id);
      if (!customer) continue;

      const whatsappNumber = customer.whatsapp_number || customer.mobile_number;
      if (!whatsappNumber) {
        messagesFailed++;
        errors.push(`${customer.full_name} (${customer.unique_id}): No WhatsApp/phone number`);
        continue;
      }

      try {
        const customerBills = allBillsTyped.filter(b => b.customer_id === customer.id);
        const arrearsBills = customerBills.filter(b => b.billing_month < billingDate);
        const totalArrears = arrearsBills.reduce((sum, b) => sum + (Number(b.amount) - Number(b.paid_amount)), 0);
        const currentCharge = Number(bill.amount) - Number(bill.paid_amount);
        const totalDue = currentCharge + totalArrears;

        let arrearsText = "";
        if (totalArrears > 0) {
          arrearsText = `\n(${arrearsBills.length} overdue bill${arrearsBills.length > 1 ? 's' : ''})`;
        }

        let dvaText = "";
        if (customer.paystack_dva_account_number) {
          const baseName = (customer.paystack_dva_account_name || customer.full_name || "").toUpperCase();
          const dvaDisplayName = baseName.startsWith("STRATHMOREGLO/")
            ? baseName
            : `STRATHMOREGLO/${baseName.replace(/^STRATHMOREGLO\/?/i, "").trim()}`;
          dvaText = `\n\n*Pay via Dedicated Account:*\nBank: ${customer.paystack_dva_bank_name}\nAccount No: ${customer.paystack_dva_account_number}\nAccount Name: ${dvaDisplayName}`;
        }

        const housing: any = (customer as any).housing_numbers;
        const streetObj: any = housing?.streets;
        const estateObj: any = streetObj?.estates;
        const customerAddress = housing
          ? `No ${housing.number}${streetObj?.name ? `, ${streetObj.name} street` : ""}${estateObj?.name ? `, ${estateObj.name} estate` : ""}`
          : "";
        const addressLine = customerAddress ? `\nAddress: ${customerAddress}` : "";

        const whatsappMessage = `*LAWMA Waste Disposal Bill*\n*Strathmore Global Ventures*\n\nDear ${customer.full_name},\nCustomer ID: ${customer.unique_id}${addressLine}\n\n*Bill for ${formatMonth(billingDate)}*${arrearsText}\n\n*Total Amount Due: ₦${totalDue.toLocaleString()}*${dvaText}\n\nA ₦200 processing fee applies to all payments.\n\nFor enquiries, visit sgvnigeria.com`;


        await supabase.from("notification_logs").insert({
          customer_id: customer.id,
          channel: "whatsapp",
          status: "sent",
          message_content: whatsappMessage,
          sent_at: new Date().toISOString(),
        });

        messagesSent++;
      } catch (err) {
        messagesFailed++;
        errors.push(`${customer.full_name}: ${err instanceof Error ? err.message : "Unknown error"}`);

        try { await supabase.from("notification_logs").insert({
          customer_id: customer.id,
          channel: "whatsapp",
          status: "failed",
          message_content: `Failed to send bill notification`,
          error_message: err instanceof Error ? err.message : "Unknown error",
        }); } catch (_) {}
      }
    }

    if (runId) {
      const { data: run } = await supabase
        .from("bill_generation_runs")
        .select("notification_channels")
        .eq("id", runId)
        .single();

      const channels = run?.notification_channels || [];
      if (!channels.includes("whatsapp")) channels.push("whatsapp");

      await supabase
        .from("bill_generation_runs")
        .update({ notification_channels: channels })
        .eq("id", runId);
    }

    console.log(`Bulk WhatsApp: ${messagesSent} logged, ${messagesFailed} failed`);

    return new Response(
      JSON.stringify({ success: true, messagesSent, messagesFailed, errors: errors.length > 0 ? errors : undefined }),
      { status: 200, headers: { "Content-Type": "application/json", ...corsHeaders } }
    );
  } catch (error) {
    console.error("Error sending bulk WhatsApp:", error);
    return new Response(
      JSON.stringify({ error: error instanceof Error ? error.message : "Unknown error" }),
      { status: 400, headers: { "Content-Type": "application/json", ...corsHeaders } }
    );
  }
});