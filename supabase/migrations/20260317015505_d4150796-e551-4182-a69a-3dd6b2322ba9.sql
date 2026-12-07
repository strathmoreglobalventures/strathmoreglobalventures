CREATE OR REPLACE FUNCTION public.get_customer_space_pricing()
RETURNS TABLE(customer_id uuid, category text, property_type text, units_occupied integer, price_per_unit numeric, monthly_total numeric)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  current_customer public.customers%ROWTYPE;
  space jsonb;
  resolved_housing_type text;
  resolved_property_type text;
  resolved_units integer;
  resolved_price numeric;
BEGIN
  SELECT *
  INTO current_customer
  FROM public.customers
  WHERE user_id = auth.uid()
  ORDER BY
    CASE
      WHEN identity_verified_at IS NOT NULL AND password_set_at IS NOT NULL THEN 3
      WHEN password_set_at IS NOT NULL THEN 2
      WHEN identity_verified_at IS NOT NULL THEN 1
      ELSE 0
    END DESC,
    updated_at DESC NULLS LAST,
    created_at DESC NULLS LAST,
    id DESC
  LIMIT 1;

  IF current_customer.id IS NULL THEN
    RETURN;
  END IF;

  IF current_customer.property_spaces IS NULL OR jsonb_typeof(current_customer.property_spaces) <> 'array' THEN
    RETURN;
  END IF;

  FOR space IN SELECT * FROM jsonb_array_elements(current_customer.property_spaces)
  LOOP
    resolved_property_type := COALESCE(space->>'property_type', space->>'space_name');

    IF resolved_property_type IS NULL OR lower(resolved_property_type) = 'general' THEN
      CONTINUE;
    END IF;

    resolved_housing_type := CASE lower(COALESCE(space->>'category', ''))
      WHEN 'residential' THEN 'residential'
      WHEN 'commercial' THEN 'commercial'
      WHEN 'institutional' THEN 'institutional'
      ELSE lower(COALESCE(space->>'category', ''))
    END;

    resolved_units := GREATEST(COALESCE((space->>'units_occupied')::integer, 1), 1);

    SELECT price
    INTO resolved_price
    FROM public.property_pricing
    WHERE housing_type = resolved_housing_type
      AND housing_subtype = resolved_property_type
    LIMIT 1;

    customer_id := current_customer.id;
    category := COALESCE(space->>'category', 'Unknown');
    property_type := resolved_property_type;
    units_occupied := resolved_units;
    price_per_unit := resolved_price;
    monthly_total := COALESCE(resolved_price, 0) * resolved_units;
    RETURN NEXT;
  END LOOP;
END;
$function$;