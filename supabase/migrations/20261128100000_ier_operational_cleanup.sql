-- Reversible cleanup for the IER rebrand. Historical transactions and balances remain stored.
-- These legacy locations are hidden from live inventory; set is_active=true to restore them.
UPDATE public.locations
SET is_active = false
WHERE name IN (
  'Guadalajara Retail Store',
  'Mexico City Retail Store',
  'Monterrey Distribution Warehouse'
)
AND is_active = true;

-- Calculate valuation and turnover from the locations currently operated by IER.
CREATE OR REPLACE FUNCTION public.erp_get_financial_report(p_from date DEFAULT current_date-30,p_to date DEFAULT current_date)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE v_sales numeric(14,2); v_returns numeric(14,2); v_exchange_sales numeric(14,2);
  v_cogs numeric(14,2); v_exchange_cogs numeric(14,2); v_return_cogs numeric(14,2);
  v_tax numeric(14,2); v_tax_refunded numeric(14,2); v_exchange_tax numeric(14,2);
  v_inventory numeric(14,2); v_units numeric; v_turnover numeric;
BEGIN
  PERFORM private.erp_require_staff();
  IF p_from IS NULL OR p_to IS NULL OR p_from>p_to THEN RAISE EXCEPTION 'Choose a valid report date range.'; END IF;
  SELECT COALESCE(sum(subtotal-discount),0),COALESCE(sum(cogs),0),COALESCE(sum(tax),0)
    INTO v_sales,v_cogs,v_tax FROM public.pos_sales WHERE created_at::date BETWEEN p_from AND p_to;
  SELECT COALESCE(sum(r.refund_amount/(1+COALESCE(s.tax_rate,0))),0),
         COALESCE(sum(r.exchange_amount/(1+COALESCE(s.tax_rate,0))),0),
         COALESCE(sum((r.refund_amount/(1+COALESCE(s.tax_rate,0)))*COALESCE(s.tax_rate,0)),0),
         COALESCE(sum((r.exchange_amount/(1+COALESCE(s.tax_rate,0)))*COALESCE(s.tax_rate,0)),0)
    INTO v_returns,v_exchange_sales,v_tax_refunded,v_exchange_tax
    FROM public.erp_returns r JOIN public.pos_sales s ON s.id=r.original_sale_id
    WHERE r.created_at::date BETWEEN p_from AND p_to;
  SELECT COALESCE(sum(unit_cost*quantity) FILTER (WHERE disposition='restock'),0),
         COALESCE(sum(unit_cost*quantity) FILTER (WHERE disposition='exchange_out'),0)
    INTO v_return_cogs,v_exchange_cogs
    FROM public.erp_return_lines rl JOIN public.erp_returns r ON r.id=rl.return_id
    WHERE r.created_at::date BETWEEN p_from AND p_to;
  SELECT COALESCE(sum(b.quantity_on_hand*p.cost),0),COALESCE(sum(b.quantity_on_hand),0)
    INTO v_inventory,v_units
    FROM public.inventory_balances b JOIN public.products p ON p.id=b.product_id JOIN public.locations l ON l.id=b.location_id WHERE l.is_active;
  v_turnover := CASE WHEN v_inventory<=0 THEN 0 ELSE round((v_cogs+v_exchange_cogs-v_return_cogs)/v_inventory,3) END;
  RETURN jsonb_build_object(
    'from',p_from,'to',p_to,
    'profit_and_loss',jsonb_build_object('gross_sales',v_sales+v_exchange_sales,'sales_returns',v_returns,'net_revenue',v_sales+v_exchange_sales-v_returns,
      'cost_of_goods_sold',greatest(v_cogs+v_exchange_cogs-v_return_cogs,0),
      'gross_profit',(v_sales+v_exchange_sales-v_returns)-greatest(v_cogs+v_exchange_cogs-v_return_cogs,0),
      'sales_tax_collected',v_tax-v_tax_refunded+v_exchange_tax),
    'inventory_valuation',jsonb_build_object('method','weighted average product cost','value',round(v_inventory,2),'units',v_units),
    'inventory_turnover',v_turnover
  );
END;
$$;
REVOKE ALL ON FUNCTION public.erp_get_financial_report(date,date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.erp_get_financial_report(date,date) TO authenticated;

-- Exclude retired products from current top-seller rankings while preserving historical sales records.
CREATE OR REPLACE FUNCTION public.erp_get_manager_reports(p_from date DEFAULT current_date-30,p_to date DEFAULT current_date)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE v_sales jsonb; v_top jsonb; v_low jsonb; v_locations jsonb; v_production jsonb; v_suppliers jsonb;
BEGIN
  PERFORM private.erp_require_staff();
  IF p_from>p_to THEN RAISE EXCEPTION 'Choose a valid report date range.'; END IF;
  SELECT COALESCE(jsonb_agg(jsonb_build_object('day',d.day,'sales',d.sales,'orders',d.orders) ORDER BY d.day),'[]'::jsonb)
    INTO v_sales FROM (
      SELECT created_at::date AS day,round(sum(total),2) AS sales,count(*) AS orders
      FROM public.pos_sales WHERE created_at::date BETWEEN p_from AND p_to GROUP BY created_at::date
    ) d;
  SELECT COALESCE(jsonb_agg(jsonb_build_object('sku',sku,'product_name',product_name,'units',units,'revenue',revenue) ORDER BY units DESC),'[]'::jsonb)
    INTO v_top FROM (
      SELECT p.sku,p.name AS product_name,sum(l.quantity)::integer AS units,round(sum(l.line_subtotal),2) AS revenue
      FROM public.pos_sale_lines l JOIN public.pos_sales s ON s.id=l.sale_id JOIN public.products p ON p.id=l.product_id
      WHERE s.created_at::date BETWEEN p_from AND p_to AND p.is_active GROUP BY p.sku,p.name ORDER BY sum(l.quantity) DESC LIMIT 10
    ) t;
  SELECT COALESCE(jsonb_agg(jsonb_build_object('sku',sku,'product_name',product_name,'available',on_hand-reserved,
      'suggested_order_quantity',suggested_order_quantity,'order_by',order_by) ORDER BY on_hand-reserved),'[]'::jsonb)
    INTO v_low FROM public.erp_get_reorder_recommendations();
  SELECT COALESCE(jsonb_agg(jsonb_build_object('location',l.name,'units',COALESCE(x.units,0),'value',round(COALESCE(x.value,0),2)) ORDER BY l.name),'[]'::jsonb)
    INTO v_locations FROM public.locations l LEFT JOIN (
      SELECT b.location_id,sum(b.quantity_on_hand)::integer AS units,sum(b.quantity_on_hand*p.cost) AS value
      FROM public.inventory_balances b JOIN public.products p ON p.id=b.product_id GROUP BY b.location_id
    ) x ON x.location_id=l.id WHERE l.is_active;
  SELECT COALESCE(jsonb_agg(jsonb_build_object('sku',sku,'product_name',product_name,'status',status,'yield_percent',yield_percent,
      'scrap_rate',scrap_rate,'cycle_minutes',cycle_minutes) ORDER BY work_order_number DESC),'[]'::jsonb)
    INTO v_production FROM public.erp_get_production_report(p_from,p_to);
  SELECT COALESCE(jsonb_agg(jsonb_build_object('supplier',supplier_name,'rating',overall_rating,'on_time_rate',on_time_delivery_rate,
      'fill_rate',average_fill_rate,'owed',amount_owed) ORDER BY supplier_name),'[]'::jsonb)
    INTO v_suppliers FROM public.erp_get_supplier_scorecards();
  RETURN jsonb_build_object('sales_by_day',v_sales,'top_items',v_top,'low_stock',v_low,'inventory_by_location',v_locations,
    'production',v_production,'supplier_performance',v_suppliers);
END;
$$;
REVOKE ALL ON FUNCTION public.erp_get_manager_reports(date,date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.erp_get_manager_reports(date,date) TO authenticated;
