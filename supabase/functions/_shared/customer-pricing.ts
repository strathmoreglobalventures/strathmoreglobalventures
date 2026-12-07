import type { SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2";

type CustomerSpace = {
  category?: string | null;
  property_type?: string | null;
  space_name?: string | null;
  units_occupied?: number | null;
  custom_price?: number | null;
};

type CustomerPricingSource = {
  id: string;
  property_spaces?: CustomerSpace[] | null;
};

type MonthlyChargeSource = "property_pricing" | "latest_bill" | "latest_paid_payment" | "unresolved";

export type MonthlyChargeResolution = {
  monthlyCharge: number;
  missingPricing: string[];
  source: MonthlyChargeSource;
};

const normalizeHousingType = (value?: string | null) => {
  const normalized = String(value ?? "").trim().toLowerCase();
  if (normalized === "residential" || normalized === "commercial" || normalized === "institutional") {
    return normalized;
  }
  return normalized;
};

const normalizeSubtype = (value?: string | null) => String(value ?? "").trim();

export const calculateCustomerMonthlyCharge = async (
  supabase: SupabaseClient,
  customer: CustomerPricingSource,
) => {
  const propertySpaces = Array.isArray(customer.property_spaces) ? customer.property_spaces : [];

  const billableSpaces = propertySpaces
    .map((space) => ({
      housing_type: normalizeHousingType(space.category),
      housing_subtype: normalizeSubtype(space.property_type ?? space.space_name),
      units_occupied: Math.max(Number(space.units_occupied ?? 1), 1),
      custom_price: space.custom_price != null && Number(space.custom_price) > 0 ? Number(space.custom_price) : null,
    }))
    .filter((space) => space.housing_subtype && space.housing_type && space.housing_subtype.toLowerCase() !== "general");

  if (!billableSpaces.length) {
    return { monthlyCharge: 0, missingPricing: [] as string[] };
  }

  const pricingKeys = Array.from(new Set(billableSpaces.map((space) => `${space.housing_type}:::${space.housing_subtype}`)));
  const subtypeList = Array.from(new Set(billableSpaces.map((space) => space.housing_subtype)));
  const housingTypeList = Array.from(new Set(billableSpaces.map((space) => space.housing_type)));

  const { data: pricingRows, error } = await supabase
    .from("property_pricing")
    .select("housing_type, housing_subtype, price")
    .in("housing_type", housingTypeList)
    .in("housing_subtype", subtypeList);

  if (error) {
    throw new Error(`Failed to resolve customer pricing: ${error.message}`);
  }

  const priceMap = new Map(
    (pricingRows ?? []).map((row) => [
      `${normalizeHousingType(row.housing_type)}:::${normalizeSubtype(row.housing_subtype)}`,
      Number(row.price ?? 0),
    ]),
  );

  let monthlyCharge = 0;
  const missingPricing: string[] = [];

  for (const space of billableSpaces) {
    // Custom price takes priority over pricing matrix
    if (space.custom_price !== null) {
      monthlyCharge += space.custom_price * space.units_occupied;
      continue;
    }

    const key = `${space.housing_type}:::${space.housing_subtype}`;
    const matchedPrice = priceMap.get(key);

    if (matchedPrice === undefined) {
      if (!missingPricing.includes(key)) missingPricing.push(key);
      continue;
    }

    monthlyCharge += matchedPrice * space.units_occupied;
  }

  const unresolvedKeys = pricingKeys.filter((key) => !priceMap.has(key));
  for (const key of unresolvedKeys) {
    if (!missingPricing.includes(key)) missingPricing.push(key);
  }

  return { monthlyCharge, missingPricing };
};

export const resolveAuthoritativeMonthlyCharge = async (
  supabase: SupabaseClient,
  customer: CustomerPricingSource,
): Promise<MonthlyChargeResolution> => {
  const pricingResult = await calculateCustomerMonthlyCharge(supabase, customer);

  if (pricingResult.monthlyCharge > 0) {
    return { ...pricingResult, source: "property_pricing" };
  }

  const { data: latestBill } = await supabase
    .from("customer_bills")
    .select("amount")
    .eq("customer_id", customer.id)
    .gt("amount", 0)
    .order("billing_month", { ascending: false })
    .limit(1)
    .maybeSingle();

  const latestBillAmount = Number(latestBill?.amount ?? 0);
  if (latestBillAmount > 0) {
    return {
      monthlyCharge: latestBillAmount,
      missingPricing: pricingResult.missingPricing,
      source: "latest_bill",
    };
  }

  const { data: latestPaidPayment } = await supabase
    .from("payment_requests")
    .select("amount")
    .eq("customer_id", customer.id)
    .eq("status", "paid")
    .gt("amount", 0)
    .order("paid_at", { ascending: false, nullsFirst: false })
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  const latestPaidAmount = Number(latestPaidPayment?.amount ?? 0);
  if (latestPaidAmount > 0) {
    return {
      monthlyCharge: latestPaidAmount,
      missingPricing: pricingResult.missingPricing,
      source: "latest_paid_payment",
    };
  }

  return {
    monthlyCharge: 0,
    missingPricing: pricingResult.missingPricing,
    source: "unresolved",
  };
};
