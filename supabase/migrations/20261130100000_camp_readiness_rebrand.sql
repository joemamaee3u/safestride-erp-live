-- Replace the legacy night-running dashboard feature with outdoor kit readiness.
-- Update only any still-active legacy records; current catalog values are otherwise preserved.
UPDATE public.erp_system_settings
SET setting_value = '"IER Outdoor Gear"'::jsonb
WHERE setting_key = 'company_name';

UPDATE public.products
SET name = 'Summit Ridge 2P Backpacking Tent',
    category = 'Camping',
    price = 229.00,
    cost = 108.00,
    reorder_point = 10,
    lead_time_days = 18
WHERE sku = 'SSF-101'
  AND is_active
  AND name ILIKE '%nightrun%';

UPDATE public.products
SET name = 'Alpine Camp Starter Bundle',
    category = 'Bundles',
    price = 299.00,
    cost = 142.00,
    reorder_point = 8,
    lead_time_days = 18
WHERE sku = 'SSF-105'
  AND is_active
  AND name ILIKE '%nightrunner%';

CREATE OR REPLACE FUNCTION public.erp_get_dashboard()
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_today numeric;
  v_open_orders integer;
  v_low integer;
  v_production integer;
  v_recent jsonb;
  v_ready_styles integer;
  v_total_styles integer;
  v_ready_percent numeric;
BEGIN
  PERFORM private.erp_require_staff();

  SELECT COALESCE(sum(total),0)
  INTO v_today
  FROM public.pos_sales
  WHERE created_at::date = current_date;

  SELECT count(*)
  INTO v_open_orders
  FROM public.erp_sales_orders
  WHERE status = 'order_placed';

  SELECT count(*)
  INTO v_low
  FROM public.erp_get_reorder_recommendations();

  SELECT count(*)
  INTO v_production
  FROM public.erp_production_orders
  WHERE status IN ('planned','issued');

  SELECT count(*)
  INTO v_total_styles
  FROM public.products p
  WHERE p.is_active
    AND EXISTS (SELECT 1 FROM public.erp_bom b WHERE b.parent_product_id = p.id);

  SELECT count(*)
  INTO v_ready_styles
  FROM public.products p
  WHERE p.is_active
    AND EXISTS (SELECT 1 FROM public.erp_bom b WHERE b.parent_product_id = p.id)
    AND EXISTS (
      SELECT 1
      FROM public.locations l
      WHERE l.is_active
        AND l.location_type = 'retail'
        AND (
          COALESCE((
            SELECT sum(b.quantity_on_hand - b.quantity_reserved)
            FROM public.inventory_balances b
            WHERE b.product_id = p.id
              AND b.location_id = l.id
          ),0) > 0
          OR NOT EXISTS (
            SELECT 1
            FROM public.erp_bom bom
            LEFT JOIN public.inventory_balances stock
              ON stock.product_id = bom.component_product_id
              AND stock.location_id = l.id
            WHERE bom.parent_product_id = p.id
              AND COALESCE(stock.quantity_on_hand - stock.quantity_reserved,0) < bom.quantity_per
          )
        )
    );

  v_ready_percent := CASE
    WHEN v_total_styles = 0 THEN 0
    ELSE round(100.0 * v_ready_styles / v_total_styles,1)
  END;

  SELECT COALESCE(jsonb_agg(
    jsonb_build_object(
      'id', id,
      'receipt_number', receipt_number,
      'total', total,
      'source', source,
      'created_at', created_at
    )
    ORDER BY created_at DESC
  ),'[]'::jsonb)
  INTO v_recent
  FROM (
    SELECT id,receipt_number,total,source,created_at
    FROM public.pos_sales
    ORDER BY created_at DESC
    LIMIT 8
  ) r;

  RETURN jsonb_build_object(
    'today_sales', v_today,
    'open_orders', v_open_orders,
    'low_stock_items', v_low,
    'active_production_orders', v_production,
    'recent_sales', v_recent,
    'ready_outdoor_styles', v_ready_styles,
    'total_outdoor_styles', v_total_styles,
    'outdoor_readiness_percent', v_ready_percent
  );
END;
$$;

REVOKE ALL ON FUNCTION public.erp_get_dashboard() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.erp_get_dashboard() TO authenticated;
