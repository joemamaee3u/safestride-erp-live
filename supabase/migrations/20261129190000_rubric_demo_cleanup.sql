-- Keep stocked legacy components visible in inventory while removing $0 label values.
-- Their public category is Components, and POS excludes components as non-finished goods.
UPDATE public.products
SET price = round(cost * 1.25, 2)
WHERE sku IN ('CMP001','CMP002','CMP003','CMP004','CMP005')
  AND is_active
  AND category = 'Components'
  AND COALESCE(price,0) = 0
  AND cost > 0;
