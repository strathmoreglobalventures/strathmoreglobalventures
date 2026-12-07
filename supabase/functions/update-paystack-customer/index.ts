import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { corsHeaders, resolveOwnedCustomer } from "../_shared/customer-access.ts";

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const { customerId } = await req.json();

    if (!customerId) {
      return new Response(JSON.stringify({ success: false, error: "customerId is required" }), {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
        status: 400,
      });
    }

    console.log("Updating Paystack customer for:", customerId);

    const paystackSecretKey = Deno.env.get("PAYSTACK_SECRET_KEY");
    if (!paystackSecretKey) {
      throw new Error("PAYSTACK_SECRET_KEY not configured");
    }

    const ownership = await resolveOwnedCustomer(req, customerId);
    if ("error" in ownership) {
      return ownership.error!;
    }

    const supabase = ownership.supabaseAdmin;

    const { data: customer, error: customerError } = await supabase
      .from("customers")
      .select("id, unique_id, full_name, business_name, email, mobile_number, paystack_customer_code, housing_number_id")
      .eq("id", ownership.customer.id)
      .maybeSingle();

    if (customerError || !customer) {
      console.error("Error fetching customer:", customerError);
      throw new Error("Failed to fetch customer details");
    }

    if (!customer.paystack_customer_code) {
      return new Response(
        JSON.stringify({ success: false, message: "Customer has no Paystack account to update" }),
        { headers: { ...corsHeaders, "Content-Type": "application/json" }, status: 200 }
      );
    }

    const { data: housingData } = await supabase
      .from("housing_numbers")
      .select("housing_type")
      .eq("id", customer.housing_number_id)
      .maybeSingle();

    const housingType = housingData?.housing_type || "residential";
    const isCommercialOrInstitution = housingType === "commercial" || housingType === "institutional";

    let baseAccountName: string;
    if (isCommercialOrInstitution && customer.business_name) {
      baseAccountName = customer.business_name.trim();
    } else {
      baseAccountName = customer.full_name.trim();
    }

    const { data: existingCustomers } = await supabase
      .from("customers")
      .select("id, paystack_dva_account_name")
      .neq("id", ownership.customer.id);

    const existingNames = new Set(
      (existingCustomers || [])
        .map((c: { paystack_dva_account_name: string | null }) => c.paystack_dva_account_name?.trim().toLowerCase())
        .filter(Boolean)
    );

    let accountName = baseAccountName.substring(0, 100);
    let suffix = 2;
    while (existingNames.has(accountName.trim().toLowerCase())) {
      const suffixStr = ` (${suffix})`;
      accountName = baseAccountName.substring(0, 100 - suffixStr.length) + suffixStr;
      suffix++;
      if (suffix > 1000) throw new Error("Unable to generate unique account name");
    }

    const firstName = ".";
    const lastName = accountName;

    const updateResponse = await fetch(
      `https://api.paystack.co/customer/${customer.paystack_customer_code}`,
      {
        method: "PUT",
        headers: {
          "Authorization": `Bearer ${paystackSecretKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          first_name: firstName,
          last_name: lastName,
          phone: customer.mobile_number || undefined,
          metadata: {
            customer_id: ownership.customer.id,
            unique_id: customer.unique_id,
            source: "LAWMA_PAYMENT_SYSTEM"
          }
        }),
      }
    );

    const updateData = await updateResponse.json();
    console.log("Paystack customer update status:", updateData?.status === true);

    if (!updateData.status) {
      throw new Error(updateData.message || "Failed to update Paystack customer");
    }

    const { data: updatedCustomerRows, error: dbUpdateError } = await supabase
      .from("customers")
      .update({ paystack_dva_account_name: accountName })
      .eq("id", ownership.customer.id)
      .select("id");

    if (!dbUpdateError && (!updatedCustomerRows || updatedCustomerRows.length === 0)) {
      throw new Error("Failed to save updated account name: customer record was not updated");
    }

    if (dbUpdateError) {
      console.error("Error updating database:", dbUpdateError);
      throw new Error("Failed to save updated account name: " + dbUpdateError.message);
    }

    return new Response(
      JSON.stringify({
        success: true,
        message: "Paystack customer updated successfully",
        account_name: accountName,
        customer: updateData.data,
      }),
      { headers: { ...corsHeaders, "Content-Type": "application/json" }, status: 200 }
    );
  } catch (error) {
    console.error("Error updating Paystack customer:", error);
    const errorMessage = error instanceof Error ? error.message : "Unknown error";
    return new Response(
      JSON.stringify({ success: false, error: errorMessage }),
      { headers: { ...corsHeaders, "Content-Type": "application/json" }, status: 400 }
    );
  }
});
