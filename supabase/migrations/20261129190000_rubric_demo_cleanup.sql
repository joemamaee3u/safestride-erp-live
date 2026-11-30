-- Retire unused, zero-price legacy component SKUs while preserving all rows and history.
-- The records remain available for audit and inventory history, but no longer appear in active selling/planning screens.
UPDATE public.products p
SET is_active = false
WHERE p.sku IN ('CMP001','CMP002','CMP003','CMP004','CMP005')
  AND p.is_active
  AND COALESCE(p.price,0) = 0
  AND NOT EXISTS (
    SELECT 1 FROM public.inventory_balances b
    WHERE b.product_id = p.id AND (b.quantity_on_hand <> 0 OR b.quantity_reserved <> 0)
  )
  AND NOT EXISTS (
    SELECT 1 FROM public.erp_bom b
    WHERE b.parent_product_id = p.id OR b.component_product_id = p.id
  )
  AND NOT EXISTS (
    SELECT 1 FROM public.pos_sale_lines l WHERE l.product_id = p.id
  )
  AND NOT EXISTS (
    SELECT 1 FROM public.erp_sales_order_lines l WHERE l.product_id = p.id
  )
  AND NOT EXISTS (
    SELECT 1
    FROM public.erp_purchase_order_lines l
    JOIN public.erp_purchase_orders o ON o.id = l.purchase_order_id
    WHERE l.product_id = p.id AND o.status = 'order_sent'
      AND l.quantity_ordered > l.quantity_received
  );
