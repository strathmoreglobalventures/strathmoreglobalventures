import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { corsHeaders, resolveOwnedCustomer } from "../_shared/customer-access.ts";

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const { customerId } = await req.json();

    if (!customerId) {
      return new Response(JSON.stringify({ error: "customerId is required" }), {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
        status: 400,
      });
    }

    console.log("Creating Paystack DVA for customer:", customerId);

    const paystackSecretKey = Deno.env.get("PAYSTACK_SECRET_KEY");
    if (!paystackSecretKey) {
      throw new Error("PAYSTACK_SECRET_KEY not configured");
    }

    const ownership = await resolveOwnedCustomer(req, customerId);
    if ("error" in ownership) {
      return ownership.error!;
    }

    const supabase = ownership.supabaseAdmin;

    const { data: customerData, error: customerError } = await supabase
      .from("customers")
      .select("id, unique_id, full_name, business_name, email, mobile_number, whatsapp_number, housing_number_id")
      .eq("id", ownership.customer.id)
      .maybeSingle();

    if (customerError || !customerData) {
      console.error("Error fetching customer data:", customerError);
      throw new Error("Failed to fetch customer details");
    }

    const { data: housingData } = await supabase
      .from("housing_numbers")
      .select("housing_type")
      .eq("id", customerData.housing_number_id)
      .maybeSingle();

    const housingType = housingData?.housing_type || "residential";
    const isCommercialOrInstitution = housingType === "commercial" || housingType === "institutional";

    let baseAccountName: string;
    if (isCommercialOrInstitution && customerData.business_name) {
      baseAccountName = customerData.business_name.trim();
    } else {
      baseAccountName = customerData.full_name.trim();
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

    const uniquePaystackEmail = `customer_${customerData.unique_id}@lawma-payments.ng`;
    const firstName = ".";
    const lastName = accountName;
    const phone = customerData.mobile_number || customerData.whatsapp_number || undefined;

    const createCustomerResponse = await fetch("https://api.paystack.co/customer", {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${paystackSecretKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        email: uniquePaystackEmail,
        first_name: firstName,
        last_name: lastName,
        phone,
        metadata: {
          customer_id: ownership.customer.id,
          unique_id: customerData.unique_id,
          source: "LAWMA_PAYMENT_SYSTEM"
        }
      }),
    });

    const customerResult = await createCustomerResponse.json();
    console.log("Paystack customer response:", JSON.stringify(customerResult));

    if (!customerResult.status) {
      throw new Error(customerResult.message || "Failed to create Paystack customer");
    }

    const paystackCustomerCode = customerResult.data.customer_code;

    const updateCustomerResponse = await fetch(`https://api.paystack.co/customer/${paystackCustomerCode}`, {
      method: "PUT",
      headers: {
        "Authorization": `Bearer ${paystackSecretKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        first_name: firstName,
        last_name: lastName,
        phone,
      }),
    });

    const updateResult = await updateCustomerResponse.json();
    console.log("Paystack customer update response:", JSON.stringify(updateResult));

    if (!updateResult.status) {
      console.warn("Failed to update Paystack customer name, proceeding anyway:", updateResult.message);
    }

    const verifyResponse = await fetch(`https://api.paystack.co/customer/${paystackCustomerCode}`, {
      headers: { "Authorization": `Bearer ${paystackSecretKey}` },
    });
    const verifyData = await verifyResponse.json();
    console.log("Paystack customer verification:", {
      first_name: verifyData.data?.first_name,
      last_name: verifyData.data?.last_name,
      email: verifyData.data?.email,
    });

    const dvaResponse = await fetch("https://api.paystack.co/dedicated_account", {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${paystackSecretKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        customer: paystackCustomerCode,
        preferred_bank: "wema-bank",
      }),
    });

    const dvaData = await dvaResponse.json();
    console.log("Paystack DVA response:", JSON.stringify(dvaData));

    if (!dvaData.status) {
      throw new Error(dvaData.message || "Failed to create dedicated virtual account");
    }

    const dva = dvaData.data;
    const actualBankAccountName = dva.account_name || accountName;

    const { data: updatedCustomerRows, error: updateError } = await supabase
      .from("customers")
      .update({
        paystack_customer_code: paystackCustomerCode,
        paystack_dva_account_number: dva.account_number,
        paystack_dva_bank_name: dva.bank?.name || "Wema Bank",
        paystack_dva_account_name: actualBankAccountName,
      })
      .eq("id", ownership.customer.id)
      .select("id");

    if (!updateError && (!updatedCustomerRows || updatedCustomerRows.length === 0)) {
      throw new Error("Failed to save DVA details: customer record was not updated");
    }

    if (updateError) {
      console.error("Error updating customer with DVA:", updateError);
      throw new Error("Failed to save DVA details: " + updateError.message);
    }

    return new Response(
      JSON.stringify({
        success: true,
        dva: {
          account_number: dva.account_number,
          bank_name: dva.bank?.name || "Wema Bank",
          account_name: actualBankAccountName,
          customer_code: paystackCustomerCode,
        },
      }),
      {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
        status: 200,
      }
    );
  } catch (error) {
    console.error("Error creating DVA:", error);
    const errorMessage = error instanceof Error ? error.message : "Unknown error";
    return new Response(
      JSON.stringify({ error: errorMessage }),
      {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
        status: 400,
      }
    );
  }
});
