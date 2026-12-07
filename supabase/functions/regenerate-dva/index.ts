import { corsHeaders, resolveOwnedCustomer } from "../_shared/customer-access.ts";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const { customerId } = await req.json();

    if (!customerId) {
      throw new Error("customerId is required");
    }

    console.log("Regenerating DVA for customer:", customerId);

    const paystackSecretKey = Deno.env.get("PAYSTACK_SECRET_KEY");
    if (!paystackSecretKey) {
      throw new Error("PAYSTACK_SECRET_KEY not configured");
    }

    const ownership = await resolveOwnedCustomer(req, customerId);
    if ("error" in ownership) {
      return ownership.error!;
    }

    const supabase = ownership.supabaseAdmin;

    const { data: customer, error: custError } = await supabase
      .from("customers")
      .select(
        "id, unique_id, full_name, business_name, email, mobile_number, whatsapp_number, housing_number_id, paystack_customer_code, paystack_dva_account_number, paystack_dva_bank_name, paystack_dva_account_name"
      )
      .eq("id", ownership.customer.id)
      .maybeSingle();

    if (custError || !customer) {
      throw new Error("Customer not found");
    }

    // Snapshot old DVA details (we will only persist them to history AFTER we
    // confirm the newly-generated DVA is genuinely different — this prevents
    // duplicate "deactivated" rows that share the same account number as the
    // active one, which is exactly the bug we are fixing.)
    const oldDvaSnapshot = customer.paystack_dva_account_number
      ? {
          account_number: customer.paystack_dva_account_number,
          bank_name: customer.paystack_dva_bank_name || "Wema Bank",
          account_name: customer.paystack_dva_account_name || "Unknown",
          paystack_customer_code: customer.paystack_customer_code,
        }
      : null;

    if (customer.paystack_dva_account_number) {
      try {
        const fetchRes = await fetch(
          `https://api.paystack.co/dedicated_account?account_number=${customer.paystack_dva_account_number}`,
          {
            headers: { Authorization: `Bearer ${paystackSecretKey}` },
          }
        );
        const fetchData = await fetchRes.json();

        if (fetchData.status && fetchData.data?.length > 0) {
          const dvaId = fetchData.data[0].id;
          const deactivateRes = await fetch(
            `https://api.paystack.co/dedicated_account/${dvaId}`,
            {
              method: "DELETE",
              headers: { Authorization: `Bearer ${paystackSecretKey}` },
            }
          );
          const deactivateData = await deactivateRes.json();

          if (!deactivateData.status) {
            console.warn("DVA deactivation warning:", deactivateData.message);
          }
        }
      } catch (deactivateErr) {
        console.error("Error deactivating old DVA:", deactivateErr);
      }
    }

    await supabase
      .from("customers")
      .update({
        paystack_customer_code: null,
        paystack_dva_account_number: null,
        paystack_dva_bank_name: null,
        paystack_dva_account_name: null,
      })
      .eq("id", ownership.customer.id)
      .eq("user_id", ownership.userId!);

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

    // CRITICAL: append a per-regeneration timestamp + random token so Paystack
    // creates a brand-new customer record (and therefore a brand-new DVA).
    // Without this, Paystack treats the email as idempotent, returns the
    // existing customer, and re-issues the SAME account number — which is
    // exactly what produced the duplicate "deactivated" rows in history.
    const regenToken = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
    const uniquePaystackEmail = `customer_${customer.unique_id}_${regenToken}@lawma-payments.ng`;
    const firstName = ".";
    const lastName = accountName;
    const phone = customer.mobile_number || customer.whatsapp_number || undefined;

    const createCustomerResponse = await fetch(
      "https://api.paystack.co/customer",
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${paystackSecretKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          email: uniquePaystackEmail,
          first_name: firstName,
          last_name: lastName,
          phone,
          metadata: {
            customer_id: ownership.customer.id,
            unique_id: customer.unique_id,
            source: "LAWMA_PAYMENT_SYSTEM",
          },
        }),
      }
    );

    const customerResult = await createCustomerResponse.json();

    if (!customerResult.status) {
      throw new Error(
        customerResult.message || "Failed to create Paystack customer"
      );
    }

    const paystackCustomerCode = customerResult.data.customer_code;

    await fetch(
      `https://api.paystack.co/customer/${paystackCustomerCode}`,
      {
        method: "PUT",
        headers: {
          Authorization: `Bearer ${paystackSecretKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          first_name: firstName,
          last_name: lastName,
          phone,
        }),
      }
    );

    const dvaResponse = await fetch(
      "https://api.paystack.co/dedicated_account",
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${paystackSecretKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          customer: paystackCustomerCode,
          preferred_bank: "wema-bank",
        }),
      }
    );

    const dvaData = await dvaResponse.json();

    if (!dvaData.status) {
      throw new Error(
        dvaData.message || "Failed to create new dedicated virtual account"
      );
    }

    const dva = dvaData.data;
    const actualBankAccountName = dva.account_name || accountName;

    // Safety check: if Paystack returned the EXACT same account number,
    // do not pollute history and surface a clear error to the admin.
    if (
      oldDvaSnapshot &&
      dva.account_number &&
      dva.account_number === oldDvaSnapshot.account_number
    ) {
      console.error(
        "Regeneration produced an identical DVA — aborting to avoid duplicates",
        { account_number: dva.account_number }
      );
      throw new Error(
        "Paystack returned the same virtual account number. Please retry in a moment."
      );
    }

    // Now (and only now) archive the old DVA into history.
    if (oldDvaSnapshot) {
      const { error: archiveError } = await supabase
        .from("customer_dva_history")
        .insert({
          customer_id: customer.id,
          account_number: oldDvaSnapshot.account_number,
          bank_name: oldDvaSnapshot.bank_name,
          account_name: oldDvaSnapshot.account_name,
          paystack_customer_code: oldDvaSnapshot.paystack_customer_code,
          deactivation_reason: "name_change",
        });
      if (archiveError) {
        console.error("Error archiving old DVA:", archiveError);
      }
    }

    const { error: updateError } = await supabase
      .from("customers")
      .update({
        paystack_customer_code: paystackCustomerCode,
        paystack_dva_account_number: dva.account_number,
        paystack_dva_bank_name: dva.bank?.name || "Wema Bank",
        paystack_dva_account_name: actualBankAccountName,
      })
      .eq("id", ownership.customer.id)
      .eq("user_id", ownership.userId!);

    if (updateError) {
      throw new Error("Failed to save new DVA details: " + updateError.message);
    }

    if (customer.email) {
      try {
        const resendApiKey = Deno.env.get("RESEND_API_KEY");
        if (resendApiKey) {
          const oldAccNum = customer.paystack_dva_account_number || "N/A";
          const newAccNum = dva.account_number;
          const bankName = dva.bank?.name || "Wema Bank";

          const emailHtml = `
            <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px;">
              <h2 style="color: #1a1a2e;">Your Virtual Account Has Been Updated</h2>
              <p>Dear ${customer.full_name},</p>
              <p>Your dedicated virtual account number has been changed. Please use the <strong>new account details</strong> below for all future payments:</p>
              <div style="background: #f8f9fa; border-left: 4px solid #e74c3c; padding: 15px; margin: 20px 0; border-radius: 4px;">
                <p style="margin: 0 0 5px; color: #999; font-size: 13px;">OLD Account (No longer active)</p>
                <p style="margin: 0; text-decoration: line-through; color: #999;">${oldAccNum}</p>
              </div>
              <div style="background: #f0fdf4; border-left: 4px solid #22c55e; padding: 15px; margin: 20px 0; border-radius: 4px;">
                <p style="margin: 0 0 5px; color: #16a34a; font-size: 13px; font-weight: bold;">NEW Account Details</p>
                <p style="margin: 0;"><strong>Bank:</strong> ${bankName}</p>
                <p style="margin: 0;"><strong>Account Number:</strong> ${newAccNum}</p>
                <p style="margin: 0;"><strong>Account Name:</strong> ${actualBankAccountName}</p>
              </div>
              <p style="color: #e74c3c; font-weight: bold;">Please do NOT send payments to the old account number.</p>
              <p>If you have any questions, please contact support.</p>
              <p style="color: #666; font-size: 12px; margin-top: 30px;">— LAWMA Payment System</p>
            </div>
          `;

          const emailRes = await fetch("https://api.resend.com/emails", {
            method: "POST",
            headers: {
              Authorization: `Bearer ${resendApiKey}`,
              "Content-Type": "application/json",
            },
            body: JSON.stringify({
              from: "SGV Waste Management <bills@sgvnigeria.online>",
              to: [customer.email],
              subject: "Your Virtual Account Number Has Changed",
              html: emailHtml,
            }),
          });

          const emailResult = await emailRes.json();

          await supabase.from("notification_logs").insert({
            customer_id: customer.id,
            channel: "email",
            status: emailRes.ok ? "sent" : "failed",
            message_content: `DVA changed from ${oldAccNum} to ${newAccNum}`,
            error_message: emailRes.ok ? null : JSON.stringify(emailResult),
          });
        }
      } catch (emailErr) {
        console.error("Failed to send DVA change notification:", emailErr);
      }
    }

    const whatsappNumber = customer.whatsapp_number || customer.mobile_number;
    if (whatsappNumber) {
      try {
        const oldAccNum = customer.paystack_dva_account_number || "N/A";
        const newAccNum = dva.account_number;
        const bankName = dva.bank?.name || "Wema Bank";

        const whatsappMessage = `*LAWMA Payment System*\n\nDear ${customer.full_name},\n\nYour virtual account has been updated.\n\n*OLD Account (Deactivated):*\n${oldAccNum}\n\n*NEW Account Details:*\nBank: ${bankName}\nAccount No: ${newAccNum}\nAccount Name: ${actualBankAccountName}\n\nPlease use ONLY the new account number for future payments.\n\nQuestions? Contact support.`;

        await supabase.from("notification_logs").insert({
          customer_id: customer.id,
          channel: "whatsapp",
          status: "pending",
          message_content: whatsappMessage,
        });
      } catch (whatsappErr) {
        console.error("Failed to log WhatsApp notification:", whatsappErr);
      }
    }

    return new Response(
      JSON.stringify({
        success: true,
        old_dva: {
          account_number: customer.paystack_dva_account_number,
          account_name: customer.paystack_dva_account_name,
          bank_name: customer.paystack_dva_bank_name,
        },
        new_dva: {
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
    console.error("Error regenerating DVA:", error);
    const errorMessage =
      error instanceof Error ? error.message : "Unknown error";
    return new Response(JSON.stringify({ error: errorMessage }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
      status: 400,
    });
  }
});
