-- Unlink duplicate customer records so each authenticated user maps to exactly one customer.
WITH ranked_customers AS (
  SELECT
    id,
    user_id,
    row_number() OVER (
      PARTITION BY user_id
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
    ) AS rank_position
  FROM public.customers
  WHERE user_id IS NOT NULL
)
UPDATE public.customers AS c
SET user_id = NULL,
    updated_at = now()
FROM ranked_customers rc
WHERE c.id = rc.id
  AND rc.rank_position > 1;

-- Enforce a single linked customer per authenticated user going forward.
CREATE UNIQUE INDEX IF NOT EXISTS customers_user_id_unique
  ON public.customers (user_id)
  WHERE user_id IS NOT NULL;