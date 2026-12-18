import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { createHmac } from "https://deno.land/std@0.168.0/node/crypto.ts";
import { Resend } from "https://esm.sh/resend@2.0.0";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-paystack-signature, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
};

const PROCESSING_FEE = 200;

interface PaystackEvent {
  event: string;
  data: {
    reference: string;
    amount: number;
    currency: string;
    channel: string;
    paid_at: string;
    fees: number;
    customer: {
      email: string;
      customer_code: string;
    };
    metadata?: {
      payment_request_id?: string;
      customer_id?: string;
      payment_type?: string;
      processing_fee?: number;
      bill_amount?: number;
      selected_months?: string[];
      monthly_charge?: number;
    };
    authorization?: {
      channel: string;
    };
  };
}

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const paystackSecretKey = Deno.env.get("PAYSTACK_SECRET_KEY");
    if (!paystackSecretKey) {
      throw new Error("PAYSTACK_SECRET_KEY not configured");
    }

    // 1. Verify Paystack signature
    const body = await req.text();
    const signature = req.headers.get("x-paystack-signature");

    const hash = createHmac("sha512", paystackSecretKey)
      .update(body)
      .digest("hex");

    if (hash !== signature) {
      console.error("Invalid webhook signature");
      return new Response(JSON.stringify({ error: "Invalid signature" }), {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
        status: 401,
      });
    }

    const event: PaystackEvent = JSON.parse(body);
    console.log("Paystack webhook event:", event.event, event.data);

    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const supabaseServiceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const supabase = createClient(supabaseUrl, supabaseServiceKey);

    // ATOMIC IDEMPOTENCY GUARD — claim this (event_type, reference) pair in a
    // dedicated ledger BEFORE doing any work. The UNIQUE index on
    // (event_type, reference) will reject duplicate / retried webhook
    // deliveries (Paystack retries failed deliveries up to ~5 times), so we
    // short-circuit with HTTP 200 and Paystack stops retrying. This survives
    // concurrent webhook deliveries hitting the function in parallel.
    const eventRef = event?.data?.reference;
    if (eventRef && event?.event) {
      const { error: claimError } = await supabase
        .from("paystack_webhook_events")
        .insert({
          event_type: event.event,
          reference: eventRef,
          payload: event as unknown as Record<string, unknown>,
        });

      if (claimError) {
        if ((claimError as any).code === "23505") {
          console.log("[idempotency] Duplicate webhook event, already processed:", event.event, eventRef);
          return new Response(JSON.stringify({ received: true, duplicate: true }), {
            headers: { ...corsHeaders, "Content-Type": "application/json" },
            status: 200,
          });
        }
        // Log non-unique errors but continue — downstream payment_requests
        // uniqueness still protects against duplicate credits.
        console.error("[idempotency] Failed to claim webhook event (continuing):", claimError);
      }
    }


    if (event.event === "charge.success") {
      const { reference, amount, channel, metadata, paid_at, fees } = event.data;

      // 2. STRONG idempotency — match the raw Paystack reference anywhere in
      // payment_requests OR payment_notifications. We previously only matched
      // exact `paystack_reference = reference`, but DVA payments are stored as
      // `DVA_<timestamp>_<reference>` so retried webhooks generated different
      // synthetic refs and bypassed dedupe (causing 6× duplicate credits).
      // Now we ALSO match `paystack_reference LIKE %<reference>` and
      // `payment_notifications.payment_ref = reference`. This covers:
      //   - DVA branch (synthetic ref contains raw ref)
      //   - Fee-only branch (synthetic ref contains raw ref)
      //   - Standard branch (exact match)
      const [{ data: existingPrExact }, { data: existingPrLike }, { data: existingPn }] = await Promise.all([
        supabase
          .from("payment_requests")
          .select("id, status")
          .eq("paystack_reference", reference)
          .eq("status", "paid")
          .maybeSingle(),
        supabase
          .from("payment_requests")
          .select("id, status")
          .ilike("paystack_reference", `%${reference}`)
          .eq("status", "paid")
          .limit(1)
          .maybeSingle(),
        supabase
          .from("payment_notifications")
          .select("id")
          .eq("payment_ref", reference)
          .limit(1)
          .maybeSingle(),
      ]);

      if (existingPrExact || existingPrLike || existingPn) {
        console.log("Duplicate webhook detected for reference:", reference, "- skipping (idempotency)");
        return new Response(JSON.stringify({ received: true, duplicate: true }), {
          headers: { ...corsHeaders, "Content-Type": "application/json" },
          status: 200,
        });
      }

      const amountInNaira = amount / 100;
      const paystackFee = (fees || 0) / 100;
      const paymentChannel = channel || event.data.authorization?.channel || "card";
      const isDva = paymentChannel === "dedicated_nuban" || reference?.startsWith("DVA_");
      const channelLabel = isDva ? "Virtual Account Payment" : "Online Payment";

      // 3. Handle payments <= PROCESSING_FEE — record them but credit nothing
      if (amountInNaira <= PROCESSING_FEE) {
        console.log("Payment <= processing fee:", amountInNaira, "- recording as fee-only payment");
        const customerCode = event.data.customer?.customer_code;
        let feeCustomerId: string | null = null;
        let feeCustomer: any = null;

        if (customerCode) {
          const { data: cust } = await supabase
            .from("customers")
            .select("id, whatsapp_number, full_name, email, unique_id, housing_number_id")
            .eq("paystack_customer_code", customerCode)
            .maybeSingle();
          if (cust) {
            feeCustomerId = cust.id;
            feeCustomer = cust;
          }
        }

        if (feeCustomerId && feeCustomer) {
          // Create payment_request record so it shows in dashboards.
          // DB unique index protects against duplicate fee-only inserts under retries.
          const feeReference = `DVA_FEE_${Date.now()}_${reference}`;
          const { data: feePr, error: feePrErr } = await supabase
            .from("payment_requests")
            .insert({
              customer_id: feeCustomerId,
              admin_id: feeCustomerId,
              amount: 0,
              status: "paid",
              paid_at: paid_at || new Date().toISOString(),
              paystack_reference: feeReference,
            })
            .select()
            .single();

          if (feePrErr && (feePrErr as any).code === "23505") {
            console.log("Fee-only duplicate blocked by unique index — already processed:", reference);
            return new Response(JSON.stringify({ received: true, fee_only: true, duplicate: true }), {
              headers: { ...corsHeaders, "Content-Type": "application/json" },
              status: 200,
            });
          }

          // Resolve estate/street for notification
          let estateName = null;
          let streetName = null;
          if (feeCustomer.housing_number_id) {
            const { data: hn } = await supabase
              .from("housing_numbers")
              .select("street_id")
              .eq("id", feeCustomer.housing_number_id)
              .maybeSingle();
            if (hn?.street_id) {
              const { data: st } = await supabase
                .from("streets")
                .select("name, estate_id")
                .eq("id", hn.street_id)
                .maybeSingle();
              if (st) {
                streetName = st.name;
                const { data: est } = await supabase.from("estates").select("name").eq("id", st.estate_id).maybeSingle();
                estateName = est?.name || null;
              }
            }
          }

          // Create payment_notification so it appears in admin/super-admin dashboards
          await supabase.from("payment_notifications").insert({
            payment_id: feePr?.id || null,
            customer_id: feeCustomerId,
            customer_name: feeCustomer.full_name,
            amount_paid: amountInNaira,
            transaction_fee: amountInNaira,
            payment_channel: "Virtual Account",
            payment_ref: feeReference,
            paid_at: paid_at || new Date().toISOString(),
            estate_name: estateName,
            street_name: streetName,
            is_read: false,
          });

          // Log for customer
          const feeMsg = `Dear ${feeCustomer.full_name}, your payment of ₦${amountInNaira.toLocaleString()} was received but is equal to or less than the ₦${PROCESSING_FEE.toLocaleString()} transaction processing fee. No amount was credited to your account. The entire payment covers the transaction fee only. Please pay at least ₦${PROCESSING_FEE + 1} for any amount to be credited.`;

          await supabase.from("notification_logs").insert({
            customer_id: feeCustomerId,
            channel: "whatsapp",
            status: "pending",
            message_content: feeMsg,
            sent_at: new Date().toISOString(),
          });

          // Also log a ledger-style notification
          await supabase.from("notification_logs").insert({
            customer_id: feeCustomerId,
            channel: "virtual_account",
            status: "sent",
            message_content: `FEE-ONLY PAYMENT: ₦${amountInNaira.toLocaleString()} received via Virtual Account. Entire amount consumed by ₦${PROCESSING_FEE.toLocaleString()} processing fee. ₦0 credited to account.`,
            sent_at: new Date().toISOString(),
          });

          // Send email if available
          const resendApiKey = Deno.env.get("RESEND_API_KEY");
          if (resendApiKey && feeCustomer.email) {
            try {
              const resend = new Resend(resendApiKey);
              await resend.emails.send({
                from: "SGV Waste Management <bills@sgvnigeria.online>",
                reply_to: "bills@sgvnigeria.online",
                to: [feeCustomer.email],
                subject: `Payment of ₦${amountInNaira.toLocaleString()} — Fee Only, No Credit | LAWMA`,
                html: `<p>Dear ${feeCustomer.full_name},</p><p>We received your payment of <strong>₦${amountInNaira.toLocaleString()}</strong> via Virtual Account.</p><p>However, this amount is equal to or less than the <strong>₦${PROCESSING_FEE.toLocaleString()}</strong> transaction processing fee. <strong>No amount was credited</strong> to your waste management account.</p><p>Please pay at least <strong>₦${PROCESSING_FEE + 1}</strong> for any amount to be credited to your account.</p><p>Thank you,<br/>Strathmore Global Ventures</p>`,
                tags: [{ name: "category", value: "fee-only-payment" }],
              });
            } catch (emailErr) {
              console.error("Error sending fee-only email:", emailErr);
            }
          }
        }

        return new Response(JSON.stringify({ received: true, fee_only: true }), {
          headers: { ...corsHeaders, "Content-Type": "application/json" },
          status: 200,
        });
      }

      // 4. Calculate amounts
      const creditedAmount = amountInNaira - PROCESSING_FEE;
      const netToWallet = amountInNaira - paystackFee;

      console.log("Payment:", { amountInNaira, processingFee: PROCESSING_FEE, creditedAmount, paystackFee, netToWallet, channelLabel });

      let customerId: string | null = null;
      let paymentRequestId: string | null = metadata?.payment_request_id || null;

      // Resolve customer from payment_request or DVA
      if (paymentRequestId) {
        const { data: pr } = await supabase
          .from("payment_requests")
          .update({ status: "paid", paid_at: paid_at || new Date().toISOString() })
          .eq("id", paymentRequestId)
          .select("customer_id")
          .single();
        if (pr) customerId = pr.customer_id;
      } else if (reference) {
        const { data: pr } = await supabase
          .from("payment_requests")
          .update({ status: "paid", paid_at: paid_at || new Date().toISOString() })
          .eq("paystack_reference", reference)
          .select("customer_id, id")
          .single();
        if (pr) {
          customerId = pr.customer_id;
          paymentRequestId = pr.id;
        }
      }

      // Handle DVA payment - find customer by code
      if (isDva) {
        const customerCode = event.data.customer?.customer_code;
        if (customerCode) {
          const { data: customer } = await supabase
            .from("customers")
            .select("id")
            .eq("paystack_customer_code", customerCode)
            .single();

          if (customer) {
            customerId = customer.id;
            const dvaReference = `DVA_${Date.now()}_${reference}`;

            // DB-level unique index on extract_raw_paystack_ref(paystack_reference)
            // physically prevents duplicate PAID rows for the same raw reference.
            // We catch the unique-violation (Postgres 23505) and treat it as
            // "already processed" — fully idempotent under webhook retries.
            const { data: newPr, error: insertErr } = await supabase
              .from("payment_requests")
              .insert({
                customer_id: customerId,
                admin_id: customerId,
                amount: creditedAmount,
                status: "paid",
                paid_at: paid_at || new Date().toISOString(),
                paystack_reference: dvaReference,
              })
              .select()
              .single();

            if (insertErr) {
              if ((insertErr as any).code === "23505") {
                console.log("DVA duplicate webhook blocked by unique index — already processed:", reference);
                return new Response(JSON.stringify({ received: true, duplicate: true }), {
                  headers: { ...corsHeaders, "Content-Type": "application/json" },
                  status: 200,
                });
              }
              throw insertErr;
            }
            if (newPr) paymentRequestId = newPr.id;
          }
        }
      }

      // 5-8. Process payment for customer
      if (customerId) {
        const isAdvancePayment = metadata?.payment_type === 'advance';
        let allocation: { covered: any[]; remaining: any[]; creditAdded: number } = { covered: [], remaining: [], creditAdded: 0 };

        if (isAdvancePayment && metadata?.selected_months && metadata?.monthly_charge) {
          await processAdvancePayment(supabase, customerId, creditedAmount, metadata.selected_months, Number(metadata.monthly_charge), paymentRequestId);
        } else {
          // 6 & 8. Apply credit to bills strictly oldest month first, overflow to credit balance
          allocation = await applyPaymentToBills(supabase, customerId, creditedAmount, paymentRequestId, channelLabel);
        }

      // 9. Create payment_notification for admin/super-admin dashboards
        // Special exclusion: customer at 5/7 Ajibodu street — never notify admins
        const SUPPRESS_ADMIN_NOTIFY_CUSTOMER_IDS = new Set([
          "0eccee6d-855b-4c0e-88bf-3879532af1be",
        ]);
        const suppressAdminNotify = SUPPRESS_ADMIN_NOTIFY_CUSTOMER_IDS.has(customerId);

        if (!suppressAdminNotify) {
          let pnEstateName: string | null = null;
          let pnStreetName: string | null = null;
          const { data: pnCust } = await supabase
            .from("customers")
            .select("full_name, housing_number_id, whatsapp_number")
            .eq("id", customerId)
            .maybeSingle();
          if (pnCust?.housing_number_id) {
            const { data: hn } = await supabase.from("housing_numbers").select("street_id").eq("id", pnCust.housing_number_id).maybeSingle();
            if (hn?.street_id) {
              const { data: st } = await supabase.from("streets").select("name, estate_id").eq("id", hn.street_id).maybeSingle();
              if (st) {
                pnStreetName = st.name;
                const { data: est } = await supabase.from("estates").select("name").eq("id", st.estate_id).maybeSingle();
                pnEstateName = est?.name || null;
              }
            }
          }
          const { error: pnErr } = await supabase.from("payment_notifications").insert({
            payment_id: paymentRequestId,
            customer_id: customerId,
            customer_name: pnCust?.full_name || null,
            amount_paid: amountInNaira,
            transaction_fee: PROCESSING_FEE,
            payment_channel: channelLabel,
            payment_ref: reference,
            paid_at: paid_at || new Date().toISOString(),
            estate_name: pnEstateName,
            street_name: pnStreetName,
            is_read: false,
          });
          if (pnErr && (pnErr as any).code === "23505") {
            console.log("Duplicate payment_notification blocked by unique index — skipping:", reference);
          } else if (pnErr) {
            console.error("payment_notifications insert failed:", pnErr);
          }
        } else {
          console.log("Admin payment notification suppressed for customer:", customerId);
          // DURABLE RULE: actively purge any payment_notifications that may exist
          // for this customer (covers legacy rows or duplicate webhook deliveries).
          await supabase.from("payment_notifications").delete().eq("customer_id", customerId);
        }

        // 10. Send receipt email and WhatsApp notification
        await sendPaymentConfirmationEmail(supabase, customerId, amountInNaira, creditedAmount, paymentChannel, reference, allocation);
        await sendWhatsAppNotification(supabase, customerId, amountInNaira, creditedAmount, channelLabel, reference, allocation);

        // 11. Notify super admin via email (skip for suppressed customers)
        if (!suppressAdminNotify) {
          await sendAdminPaymentNotification(supabase, customerId, amountInNaira, creditedAmount, channelLabel, reference, paid_at);
        }
      }

      console.log("Payment processed for customer:", customerId, "credited:", creditedAmount);
    }

    // Handle DVA assignment
    if (event.event === "dedicatedaccount.assign.success") {
      const { customer, dedicated_account } = event.data as any;
      if (customer?.customer_code && dedicated_account) {
        await supabase
          .from("customers")
          .update({
            paystack_dva_account_number: dedicated_account.account_number,
            paystack_dva_bank_name: dedicated_account.bank.name,
            paystack_dva_account_name: dedicated_account.account_name,
          })
          .eq("paystack_customer_code", customer.customer_code);
        console.log("DVA assigned for:", customer.customer_code);
      }
    }

    return new Response(JSON.stringify({ received: true }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
      status: 200,
    });
  } catch (error) {
    console.error("Webhook error:", error);
    return new Response(JSON.stringify({ error: error instanceof Error ? error.message : "Unknown error" }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
      status: 400,
    });
  }
});

const monthLabelOf = (billingMonth: string) =>
  new Date(billingMonth).toLocaleDateString('en-NG', { month: 'long', year: 'numeric' });

/**
 * Apply payment to bills strictly OLDEST MONTH FIRST, then overflow to credit balance.
 * Records balance_before and balance_after for ledger tracking.
 * Returns the months covered by this payment and the months still outstanding.
 */
async function applyPaymentToBills(
  supabase: any,
  customerId: string,
  amount: number,
  paymentRequestId: string | null,
  channelLabel: string
): Promise<{ covered: Array<{ month: string; label: string; amount: number; status: string }>; remaining: Array<{ month: string; label: string; outstanding: number }>; creditAdded: number }> {
  const covered: Array<{ month: string; label: string; amount: number; status: string }> = [];
  let remaining: Array<{ month: string; label: string; outstanding: number }> = [];
  let creditAdded = 0;
  try {
    const { data: bills, error: billsError } = await supabase
      .from("customer_bills")
      .select("*")
      .eq("customer_id", customerId)
      .neq("status", "paid")
      .order("billing_month", { ascending: true }); // OLDEST FIRST

    if (billsError || !bills) {
      console.error("Error fetching bills:", billsError);
      return { covered, remaining, creditAdded };
    }

    // Get current balance state (total outstanding before payment)
    const totalOutstandingBefore = bills.reduce(
      (sum: number, b: any) => sum + (Number(b.amount) - Number(b.paid_amount)), 0
    );

    // Strict chronological order — earliest overdue month is settled first
    const orderedBills = [...bills].sort((a: any, b: any) =>
      String(a.billing_month).localeCompare(String(b.billing_month))
    );

    const appliedDetails: string[] = [];

    // STEP 1: Consume any existing credit_balance against outstanding bills FIRST.
    // This guarantees that customers who carry both a credit and outstanding bills
    // have their credit auto-applied as soon as any payment activity occurs.
    const { data: customerForCredit } = await supabase
      .from("customers")
      .select("credit_balance")
      .eq("id", customerId)
      .single();

    let existingCredit = Number(customerForCredit?.credit_balance || 0);
    if (existingCredit > 0 && orderedBills.length > 0) {
      let creditLeft = existingCredit;
      for (const bill of orderedBills) {
        if (creditLeft <= 0) break;
        const billBalance = Number(bill.amount) - Number(bill.paid_amount);
        if (billBalance <= 0) continue;

        const apply = Math.min(creditLeft, billBalance);
        const newPaidAmount = Number(bill.paid_amount) + apply;
        const newStatus = newPaidAmount >= Number(bill.amount) ? "paid" : "partial";

        await supabase
          .from("customer_bills")
          .update({
            paid_amount: newPaidAmount,
            status: newStatus,
            updated_at: new Date().toISOString(),
          })
          .eq("id", bill.id);

        bill.paid_amount = newPaidAmount;
        bill.status = newStatus;

        const monthLabel = monthLabelOf(bill.billing_month);
        covered.push({ month: bill.billing_month, label: monthLabel, amount: apply, status: newStatus });
        appliedDetails.push(`Credit ₦${apply.toLocaleString()} → ${monthLabel} (${newStatus})`);
        creditLeft -= apply;
      }

      const creditUsed = existingCredit - creditLeft;
      if (creditUsed > 0) {
        const newCreditBal = existingCredit - creditUsed;
        await supabase
          .from("customers")
          .update({ credit_balance: newCreditBal, updated_at: new Date().toISOString() })
          .eq("id", customerId);

        await supabase.from("advance_payment_transactions").insert({
          customer_id: customerId,
          transaction_type: "deduction",
          amount: creditUsed,
          balance_before: existingCredit,
          balance_after: newCreditBal,
          payment_request_id: paymentRequestId,
          notes: `Credit balance auto-applied to outstanding bills before ${channelLabel} payment`,
        });
        existingCredit = newCreditBal;
      }
    }

    let remainingAmount = amount;

    for (const bill of orderedBills) {
      if (remainingAmount <= 0) break;

      const billBalance = Number(bill.amount) - Number(bill.paid_amount);
      if (billBalance <= 0) continue;

      const paymentToApply = Math.min(remainingAmount, billBalance);
      const newPaidAmount = Number(bill.paid_amount) + paymentToApply;
      const newStatus = newPaidAmount >= Number(bill.amount) ? "paid" : "partial";

      await supabase
        .from("customer_bills")
        .update({
          paid_amount: newPaidAmount,
          status: newStatus,
          updated_at: new Date().toISOString(),
        })
        .eq("id", bill.id);

      bill.paid_amount = newPaidAmount;
      bill.status = newStatus;

      const monthLabel = monthLabelOf(bill.billing_month);
      covered.push({ month: bill.billing_month, label: monthLabel, amount: paymentToApply, status: newStatus });
      appliedDetails.push(`₦${paymentToApply.toLocaleString()} → ${monthLabel} (${newStatus})`);
      console.log(`Applied ₦${paymentToApply} to bill ${bill.id} (${monthLabel}), status: ${newStatus}`);

      remainingAmount -= paymentToApply;
    }

    // Months still outstanding after this payment
    remaining = orderedBills
      .map((b: any) => ({
        month: b.billing_month,
        label: monthLabelOf(b.billing_month),
        outstanding: Number(b.amount) - Number(b.paid_amount),
      }))
      .filter((m) => m.outstanding > 0);
        // If overpayment remains, credit to credit_balance
    if (remainingAmount > 0) {
      creditAdded = remainingAmount;
      const { data: customer } = await supabase
        .from("customers")
        .select("credit_balance")
        .eq("id", customerId)
        .single();

      const currentCredit = Number(customer?.credit_balance || 0);
      const newCredit = currentCredit + remainingAmount;

      await supabase
        .from("customers")
        .update({ credit_balance: newCredit, updated_at: new Date().toISOString() })
        .eq("id", customerId);

      await supabase.from("advance_payment_transactions").insert({
        customer_id: customerId,
        transaction_type: "deposit",
        amount: remainingAmount,
        balance_before: currentCredit,
        balance_after: newCredit,
        payment_request_id: paymentRequestId,
        notes: `Overpayment credited to credit balance from ${channelLabel}. Applied: ${appliedDetails.join('; ')}`,
      });

      appliedDetails.push(`₦${remainingAmount.toLocaleString()} → Credit Balance`);
      console.log(`Overpayment ₦${remainingAmount} credited to credit balance (${currentCredit} → ${newCredit})`);

      // NEW: Persist the credit allocation on the payment record
      covered.push({
        month: "credit",
        label: "Credit Balance (Advance for Future Bills)",
        amount: remainingAmount,
        status: "credit",
      });
    }



    // Persist allocation breakdown on the payment record (used by receipts + verification)
    if (paymentRequestId) {
      await supabase
        .from("payment_requests")
        .update({
          allocation_months: covered,
          remaining_months: remaining,
          updated_at: new Date().toISOString(),
        })
        .eq("id", paymentRequestId);
    }

    // Log the ledger entry via notification
    const totalOutstandingAfter = totalOutstandingBefore - (amount - remainingAmount);
    await supabase.from("notification_logs").insert({
      customer_id: customerId,
      channel: channelLabel.includes("Virtual") ? "virtual_account" : "paystack",
      status: "sent",
      message_content: `CREDIT: ₦${amount.toLocaleString()} via ${channelLabel}. Balance: ₦${totalOutstandingBefore.toLocaleString()} → ₦${Math.max(0, totalOutstandingAfter).toLocaleString()}. ${appliedDetails.join('; ')}`,
      sent_at: new Date().toISOString(),
    });

  } catch (error) {
    console.error("Error applying payment to bills:", error);
  }
  return { covered, remaining, creditAdded };
}

/**
 * Send WhatsApp notification for payment
 */
type Allocation = {
  covered: Array<{ month: string; label: string; amount: number; status: string }>;
  remaining: Array<{ month: string; label: string; outstanding: number }>;
  creditAdded: number;
};

async function sendWhatsAppNotification(
  supabase: any,
  customerId: string,
  totalPaid: number,
  creditedAmount: number,
  channelLabel: string,
  reference: string,
  allocation?: Allocation
) {
  try {
    const { data: customer } = await supabase
      .from("customers")
      .select("full_name, whatsapp_number, unique_id, credit_balance")
      .eq("id", customerId)
      .single();

    if (!customer?.whatsapp_number) return;

    // Get remaining balance
    const { data: bills } = await supabase
      .from("customer_bills")
      .select("amount, paid_amount")
      .eq("customer_id", customerId)
      .neq("status", "paid");

    const remaining = (bills || []).reduce(
      (sum: number, b: any) => sum + (Number(b.amount) - Number(b.paid_amount)), 0
    );

    const creditBalance = Number(customer.credit_balance || 0);
    const creditMsg = creditBalance > 0 ? `\nCredit Balance: ₦${creditBalance.toLocaleString()} (will be applied to your next bill)` : '';
    const outstandingMsg = remaining > 0 ? `Outstanding Balance: ₦${remaining.toLocaleString()}` : 'All bills fully paid.';
    const coveredMsg = allocation?.covered?.length
      ? `\n\nMonth(s) Covered:\n${allocation.covered.map((c) => `- ${c.label}: ₦${Number(c.amount).toLocaleString()}${c.status === 'partial' ? ' (part payment)' : ''}`).join('\n')}`
      : '';
    const remainingMsg = allocation?.remaining?.length
      ? `\n\nMonth(s) Still Outstanding:\n${allocation.remaining.map((m) => `- ${m.label}: ₦${Number(m.outstanding).toLocaleString()}`).join('\n')}`
      : '';
    const message = `Payment Received\n\nDear ${customer.full_name},\n\nAmount Paid: ₦${totalPaid.toLocaleString()}\nProcessing Fee: ₦${PROCESSING_FEE.toLocaleString()}\nAmount Credited: ₦${creditedAmount.toLocaleString()}\nChannel: ${channelLabel}\nRef: ${reference || 'N/A'}${coveredMsg}${remainingMsg}\n\n${outstandingMsg}${creditMsg}\n\nThank you for keeping Lagos clean.\n— LAWMA Payment System`;

    await supabase.from("notification_logs").insert({
      customer_id: customerId,
      channel: "whatsapp",
      status: "pending",
      message_content: message,
      sent_at: new Date().toISOString(),
    });
  } catch (error) {
    console.error("Error sending WhatsApp notification:", error);
  }
}

async function sendPaymentConfirmationEmail(
  supabase: any,
  customerId: string,
  totalPaid: number,
  creditedAmount: number,
  channel: string,
  reference: string,
  allocation?: Allocation
) {
  const coveredHtml = allocation?.covered?.length ? `
    <div style="background-color:#ffffff;border:1px solid #d1fae5;border-radius:8px;padding:14px;margin-bottom:16px;">
      <p style="margin:0 0 8px 0;font-size:13px;font-weight:700;color:#166534;">Month(s) This Payment Covered</p>
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="font-size:13px;">
        ${allocation.covered.map((c) => `<tr><td style="padding:4px 0;color:#374151;">${c.label}${c.status === 'partial' ? ' <span style="color:#b45309;">(part payment)</span>' : ''}</td><td style="padding:4px 0;text-align:right;font-weight:600;color:#166534;">₦${Number(c.amount).toLocaleString()}</td></tr>`).join('')}
      </table>
    </div>` : '';

  const remainingHtml = allocation?.remaining?.length ? `
    <div style="background-color:#fffbeb;border:1px solid #fde68a;border-radius:8px;padding:14px;margin-bottom:16px;">
      <p style="margin:0 0 8px 0;font-size:13px;font-weight:700;color:#92400e;">Month(s) Still Outstanding</p>
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="font-size:13px;">
        ${allocation.remaining.map((m) => `<tr><td style="padding:4px 0;color:#374151;">${m.label}</td><td style="padding:4px 0;text-align:right;font-weight:600;color:#b45309;">₦${Number(m.outstanding).toLocaleString()}</td></tr>`).join('')}
      </table>
    </div>` : '';

  try {
    const resendApiKey = Deno.env.get("RESEND_API_KEY");
    if (!resendApiKey) return;

    const { data: customer } = await supabase
      .from("customers")
      .select("full_name, email, unique_id")
      .eq("id", customerId)
      .single();

    if (!customer?.email) return;

    const { data: bills } = await supabase
      .from("customer_bills")
      .select("amount, paid_amount")
      .eq("customer_id", customerId)
      .neq("status", "paid");

    const remainingBalance = (bills || []).reduce(
      (sum: number, b: any) => sum + (Number(b.amount) - Number(b.paid_amount)), 0
    );

    const now = new Date();
    const formattedDate = now.toLocaleDateString("en-NG", { year: "numeric", month: "long", day: "numeric" });
    const formattedTime = now.toLocaleTimeString("en-NG", { hour: "2-digit", minute: "2-digit" });

    const channelLabel =
      channel === "dedicated_nuban" ? "Bank Transfer (Virtual Account)"
      : channel === "card" ? "Card Payment"
      : channel.charAt(0).toUpperCase() + channel.slice(1);

    const emailHtml = `
      <!DOCTYPE html>
      <html>
      <head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1.0"></head>
      <body style="margin: 0; padding: 0; font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif; background-color: #f8fafc;">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color: #f8fafc;">
          <tr>
            <td align="center" style="padding: 20px 10px;">
              <table role="presentation" width="600" cellpadding="0" cellspacing="0" style="max-width: 600px; width: 100%; border-collapse: collapse;">
                <tr>
                  <td style="text-align: center; padding: 20px 16px; background-color: white; border-radius: 12px 12px 0 0;">
                    <table role="presentation" cellpadding="0" cellspacing="0" style="margin: 0 auto;">
                      <tr>
                        <td style="padding: 0 8px;"><img src="https://nllkahqtlghehndclpjw.supabase.co/storage/v1/object/public/email-assets/sgv-logo.jpg" alt="SGV" style="height: 45px; width: auto; border-radius: 50%; display: block;" /></td>
                        <td style="padding: 0 8px;"><img src="https://nllkahqtlghehndclpjw.supabase.co/storage/v1/object/public/email-assets/lawma-logo.png" alt="LAWMA" style="height: 50px; width: auto; display: block;" /></td>
                        <td style="padding: 0 8px;"><img src="https://nllkahqtlghehndclpjw.supabase.co/storage/v1/object/public/email-assets/lagos-coat-of-arms.png" alt="Lagos State" style="height: 50px; width: auto; display: block;" /></td>
                      </tr>
                    </table>
                  </td>
                </tr>
                <tr>
                  <td style="background: linear-gradient(135deg, #16a34a 0%, #15803d 100%); padding: 20px 24px; text-align: center;">
                    <h1 style="margin: 0; color: white; font-size: 20px;">Payment Confirmed</h1>
                    <p style="margin: 8px 0 0 0; color: rgba(255,255,255,0.9); font-size: 13px;">LAWMA Payment System</p>
                  </td>
                </tr>
                <tr>
                  <td style="background-color: white; padding: 24px 20px;">
                    <p style="margin: 0 0 16px 0; font-size: 15px; color: #374151;">Dear <strong>${customer.full_name}</strong>,</p>
                    <p style="margin: 0 0 16px 0; font-size: 14px; color: #6b7280;">We have received your payment. Thank you for keeping Lagos clean!</p>
                    
                    <div style="background-color: #f0fdf4; padding: 16px; border-radius: 8px; border-left: 4px solid #22c55e; margin-bottom: 16px;">
                      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="font-size: 14px;">
                        <tr>
                          <td style="padding: 6px 0; color: #6b7280;">Total Paid:</td>
                          <td style="padding: 6px 0; font-weight: bold; font-size: 20px; color: #166534; text-align: right;">₦${totalPaid.toLocaleString()}</td>
                        </tr>
                        <tr>
                          <td style="padding: 6px 0; color: #6b7280;">Processing Fee:</td>
                          <td style="padding: 6px 0; text-align: right; color: #92400e;">₦${PROCESSING_FEE.toLocaleString()}</td>
                        </tr>
                        <tr>
                          <td style="padding: 6px 0; color: #6b7280;">Amount Credited:</td>
                          <td style="padding: 6px 0; font-weight: bold; text-align: right; color: #166534;">₦${creditedAmount.toLocaleString()}</td>
                        </tr>
                        <tr>
                          <td style="padding: 6px 0; color: #6b7280;">Payment Method:</td>
                          <td style="padding: 6px 0; font-weight: 600; text-align: right;">${channelLabel}</td>
                        </tr>
                        <tr>
                          <td style="padding: 6px 0; color: #6b7280;">Date:</td>
                          <td style="padding: 6px 0; text-align: right;">${formattedDate} at ${formattedTime}</td>
                        </tr>
                        <tr>
                          <td style="padding: 6px 0; color: #6b7280;">Reference:</td>
                          <td style="padding: 6px 0; font-family: monospace; font-size: 11px; text-align: right; word-break: break-all;">${reference || "N/A"}</td>
                        </tr>
                        <tr>
                          <td style="padding: 6px 0; color: #6b7280;">Customer ID:</td>
                          <td style="padding: 6px 0; font-weight: 600; text-align: right;">${customer.unique_id.toString().padStart(5, "0")}</td>
                        </tr>
                      </table>
                    </div>
                    
                    ${coveredHtml}
                    ${remainingHtml}
                    ${remainingBalance > 0 ? `
                      <div style="background-color: #fef3c7; padding: 14px; border-radius: 8px; text-align: center; margin-bottom: 16px;">
                        <p style="margin: 0 0 4px 0; font-size: 13px; color: #92400e;">Remaining Balance</p>
                        <p style="margin: 0; font-size: 22px; font-weight: bold; color: #b45309;">₦${remainingBalance.toLocaleString()}</p>
                      </div>
                    ` : `
                      <div style="background-color: #f0fdf4; padding: 14px; border-radius: 8px; text-align: center; margin-bottom: 16px;">
                        <p style="margin: 0; font-size: 15px; font-weight: bold; color: #166534;">All bills fully paid</p>
                      </div>
                    `}
                    
                    <p style="margin: 24px 0 0 0; font-size: 12px; color: #9ca3af; text-align: center;">
                      This is an automated payment confirmation. If you did not make this payment, please contact support immediately.
                    </p>
                  </td>
                </tr>
                <tr>
                  <td style="text-align: center; padding: 16px; background-color: white; border-radius: 0 0 12px 12px; border-top: 1px solid #e5e7eb;">
                    <img src="https://nllkahqtlghehndclpjw.supabase.co/storage/v1/object/public/email-assets/sgv-logo.jpg" alt="SGV" style="height: 28px; width: auto; border-radius: 50%; display: inline-block;" />
                    <p style="margin: 8px 0 0 0; font-size: 12px; color: #6b7280; font-weight: 600;">Powered by Strathmore Global Ventures Payment System</p>
                    <p style="margin: 6px 0 0 0; font-size: 11px; color: #9ca3af;">&copy; ${new Date().getFullYear()} Lagos Waste Management Authority &middot; Keeping Lagos Clean</p>
                  </td>
                </tr>
              </table>
            </td>
          </tr>
        </table>
      </body>
      </html>
    `;

    const resend = new Resend(resendApiKey);
    await resend.emails.send({
      from: "SGV Waste Management <bills@sgvnigeria.online>",
      reply_to: "bills@sgvnigeria.online",
      to: [customer.email],
      subject: `Payment Confirmed - ₦${totalPaid.toLocaleString()} (₦${creditedAmount.toLocaleString()} credited) | LAWMA`,
      html: emailHtml,
      headers: {
        "List-Unsubscribe": "<mailto:bills@sgvnigeria.online?subject=unsubscribe>",
        "X-Entity-Ref-ID": `payment-confirm-${customerId}-${Date.now()}`,
      },
      tags: [{ name: "category", value: "payment-confirmation" }],
    });

    await supabase.from("notification_logs").insert({
      customer_id: customerId,
      channel: "email",
      status: "sent",
      message_content: `Payment confirmation email sent - ₦${totalPaid.toLocaleString()} paid, ₦${creditedAmount.toLocaleString()} credited`,
      sent_at: new Date().toISOString(),
    });

    console.log("Payment confirmation email sent to:", customer.email);
  } catch (error) {
    console.error("Error sending payment confirmation email:", error);
  }
}

async function processAdvancePayment(
  supabase: any,
  customerId: string,
  amount: number,
  selectedMonths: string[],
  monthlyCharge: number,
  paymentRequestId: string | null
) {
  try {
    const { data: customer } = await supabase
      .from("customers")
      .select("advance_balance, advance_months_covered")
      .eq("id", customerId)
      .single();

    const currentBalance = Number(customer?.advance_balance || 0);
    const newBalance = currentBalance + amount;

    await supabase
      .from("customers")
      .update({
        advance_balance: newBalance,
        advance_months_covered: selectedMonths,
        updated_at: new Date().toISOString(),
      })
      .eq("id", customerId);

    await supabase.from("advance_payment_transactions").insert({
      customer_id: customerId,
      transaction_type: "deposit",
      amount: amount,
      balance_before: currentBalance,
      balance_after: newBalance,
      months_covered: selectedMonths,
      payment_request_id: paymentRequestId,
      notes: `Advance payment for ${selectedMonths.length} month(s): ${selectedMonths.join(", ")}`,
    });

    console.log(`Advance payment: ₦${amount} for customer ${customerId}, balance: ${currentBalance} → ${newBalance}`);
  } catch (error) {
    console.error("Error processing advance payment:", error);
  }
}

async function sendAdminPaymentNotification(
  supabase: any,
  customerId: string,
  totalPaid: number,
  creditedAmount: number,
  channelLabel: string,
  reference: string,
  paidAt: string
) {
  try {
    const resendApiKey = Deno.env.get("RESEND_API_KEY");
    if (!resendApiKey) return;

    const { data: customer } = await supabase
      .from("customers")
      .select("full_name, unique_id, email, mobile_number, whatsapp_number, housing_number_id")
      .eq("id", customerId)
      .single();

    if (!customer) return;

    // Resolve estate and street
    let estateName = "N/A";
    let streetName = "N/A";
    let housingNumber = "N/A";
    if (customer.housing_number_id) {
      const { data: hn } = await supabase
        .from("housing_numbers")
        .select("number, street_id")
        .eq("id", customer.housing_number_id)
        .maybeSingle();
      if (hn) {
        housingNumber = hn.number || "N/A";
        if (hn.street_id) {
          const { data: st } = await supabase
            .from("streets")
            .select("name, estate_id")
            .eq("id", hn.street_id)
            .maybeSingle();
          if (st) {
            streetName = st.name || "N/A";
            const { data: est } = await supabase.from("estates").select("name").eq("id", st.estate_id).maybeSingle();
            estateName = est?.name || "N/A";
          }
        }
      }
    }

    // Get remaining balance
    const { data: bills } = await supabase
      .from("customer_bills")
      .select("amount, paid_amount")
      .eq("customer_id", customerId)
      .neq("status", "paid");

    const remainingBalance = (bills || []).reduce(
      (sum: number, b: any) => sum + (Number(b.amount) - Number(b.paid_amount)), 0
    );

    const now = new Date(paidAt || Date.now());
    const formattedDate = now.toLocaleDateString("en-NG", { year: "numeric", month: "long", day: "numeric" });
    const formattedTime = now.toLocaleTimeString("en-NG", { hour: "2-digit", minute: "2-digit" });

    const adminEmailHtml = `
      <!DOCTYPE html>
      <html>
      <head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1.0"></head>
      <body style="margin:0;padding:0;font-family:'Segoe UI',Tahoma,Geneva,Verdana,sans-serif;background-color:#f8fafc;">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color:#f8fafc;">
          <tr><td align="center" style="padding:20px 10px;">
            <table role="presentation" width="600" cellpadding="0" cellspacing="0" style="max-width:600px;width:100%;border-collapse:collapse;">
              <tr>
                <td style="background:linear-gradient(135deg,#1e40af 0%,#1d4ed8 100%);padding:20px 24px;text-align:center;border-radius:12px 12px 0 0;">
                  <h1 style="margin:0;color:white;font-size:18px;">New Payment Received</h1>
                  <p style="margin:6px 0 0;color:rgba(255,255,255,0.85);font-size:12px;">${formattedDate} at ${formattedTime}</p>
                </td>
              </tr>
              <tr>
                <td style="background-color:white;padding:24px 20px;">
                  <h2 style="margin:0 0 16px;font-size:16px;color:#1e293b;">Customer Details</h2>
                  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="font-size:14px;margin-bottom:20px;">
                    <tr><td style="padding:6px 0;color:#6b7280;width:40%;">Name:</td><td style="padding:6px 0;font-weight:600;color:#1e293b;">${esc(customer.full_name)}</td></tr>
                    <tr><td style="padding:6px 0;color:#6b7280;">Customer ID:</td><td style="padding:6px 0;font-weight:600;">${String(customer.unique_id).padStart(5,"0")}</td></tr>
                    <tr><td style="padding:6px 0;color:#6b7280;">Estate:</td><td style="padding:6px 0;">${esc(estateName)}</td></tr>
                    <tr><td style="padding:6px 0;color:#6b7280;">Street:</td><td style="padding:6px 0;">${esc(streetName)}</td></tr>
                    <tr><td style="padding:6px 0;color:#6b7280;">House No:</td><td style="padding:6px 0;">${esc(housingNumber)}</td></tr>
                    <tr><td style="padding:6px 0;color:#6b7280;">Phone:</td><td style="padding:6px 0;">${esc(customer.mobile_number || customer.whatsapp_number || "N/A")}</td></tr>
                    <tr><td style="padding:6px 0;color:#6b7280;">Email:</td><td style="padding:6px 0;">${esc(customer.email || "N/A")}</td></tr>
                  </table>

                  <div style="background-color:#f0fdf4;padding:16px;border-radius:8px;border-left:4px solid #22c55e;margin-bottom:16px;">
                    <h3 style="margin:0 0 12px;font-size:15px;color:#166534;">Payment Summary</h3>
                    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="font-size:14px;">
                      <tr><td style="padding:6px 0;color:#6b7280;">Total Paid:</td><td style="padding:6px 0;font-weight:bold;font-size:18px;color:#166534;text-align:right;">₦${totalPaid.toLocaleString()}</td></tr>
                      <tr><td style="padding:6px 0;color:#6b7280;">Processing Fee:</td><td style="padding:6px 0;text-align:right;color:#92400e;">₦${PROCESSING_FEE.toLocaleString()}</td></tr>
                      <tr><td style="padding:6px 0;color:#6b7280;">Amount Credited:</td><td style="padding:6px 0;font-weight:bold;text-align:right;color:#166534;">₦${creditedAmount.toLocaleString()}</td></tr>
                      <tr><td style="padding:6px 0;color:#6b7280;">Channel:</td><td style="padding:6px 0;font-weight:600;text-align:right;">${esc(channelLabel)}</td></tr>
                      <tr><td style="padding:6px 0;color:#6b7280;">Reference:</td><td style="padding:6px 0;font-family:monospace;font-size:11px;text-align:right;word-break:break-all;">${esc(reference || "N/A")}</td></tr>
                      <tr><td style="padding:6px 0;color:#6b7280;">Remaining Balance:</td><td style="padding:6px 0;font-weight:bold;text-align:right;color:${remainingBalance > 0 ? '#b45309' : '#166534'};">${remainingBalance > 0 ? '₦' + remainingBalance.toLocaleString() : 'Fully Paid'}</td></tr>
                    </table>
                  </div>
                </td>
              </tr>
              <tr>
                <td style="text-align:center;padding:16px;background-color:white;border-radius:0 0 12px 12px;border-top:1px solid #e5e7eb;">
                  <p style="margin:0;font-size:11px;color:#9ca3af;">This is an automated payment notification from SGV Payment System</p>
                </td>
              </tr>
            </table>
          </td></tr>
        </table>
      </body>
      </html>
    `;

    const { Resend } = await import("https://esm.sh/resend@2.0.0");
    const resend = new Resend(resendApiKey);
    await resend.emails.send({
      from: "SGV Payment Alerts <bills@sgvnigeria.online>",
      to: ["adekoyejofafunmi25@yahoo.com"],
      subject: `Payment Received: ₦${totalPaid.toLocaleString()} from ${String(customer.full_name ?? '').replace(/[\r\n<>]/g, ' ').slice(0, 120)} (${String(customer.unique_id).padStart(5,"0")})`,
      html: adminEmailHtml,
      tags: [{ name: "category", value: "admin-payment-alert" }],
    });

    console.log("Admin payment notification sent for customer:", customer.full_name);
  } catch (error) {
    console.error("Error sending admin payment notification:", error);
  }
}

function esc(v: unknown): string {
  return String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));
}
