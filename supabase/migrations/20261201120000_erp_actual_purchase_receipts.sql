-- Record the actual quantity delivered by a supplier, including short and excess receipts.
-- Excess units increase the PO total at the quoted unit cost so supplier balances stay aligned.
CREATE OR REPLACE FUNCTION public.erp_receive_purchase_order(p_purchase_order_id uuid,p_lines jsonb)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_user uuid := private.erp_require_staff();
  v_po public.erp_purchase_orders%ROWTYPE;
  v_line record;
  v_po_line public.erp_purchase_order_lines%ROWTYPE;
  v_old_qty integer;
  v_old_cost numeric(14,4);
  v_total_received boolean;
  v_new_received integer;
  v_overage_delta integer;
  v_overage_cost numeric(14,2) := 0;
BEGIN
  SELECT * INTO v_po
    FROM public.erp_purchase_orders
   WHERE id = p_purchase_order_id
   FOR UPDATE;

  IF NOT FOUND OR v_po.status NOT IN ('order_sent','received') THEN
    RAISE EXCEPTION 'This purchase order cannot receive more items.';
  END IF;
  IF p_lines IS NULL OR jsonb_typeof(p_lines) <> 'array' OR jsonb_array_length(p_lines) = 0 THEN
    RAISE EXCEPTION 'Enter received quantities.';
  END IF;

  FOR v_line IN
    SELECT x.line_id, x.quantity
      FROM jsonb_to_recordset(p_lines) AS x(line_id uuid, quantity integer)
     ORDER BY x.line_id
  LOOP
    IF v_line.quantity IS NULL OR v_line.quantity <= 0 THEN
      RAISE EXCEPTION 'Received quantities must be positive.';
    END IF;

    SELECT * INTO v_po_line
      FROM public.erp_purchase_order_lines
     WHERE id = v_line.line_id AND purchase_order_id = p_purchase_order_id
     FOR UPDATE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Purchase order item not found.';
    END IF;

    v_new_received := v_po_line.quantity_received + v_line.quantity;
    -- Charge only newly accepted excess units; the original ordered quantity remains intact
    -- so supplier fill-rate reporting still compares receipts with the original PO quantity.
    v_overage_delta := GREATEST(v_new_received - v_po_line.quantity_ordered, 0)
      - GREATEST(v_po_line.quantity_received - v_po_line.quantity_ordered, 0);
    v_overage_cost := v_overage_cost + (v_overage_delta * v_po_line.unit_cost);

    SELECT COALESCE(sum(quantity_on_hand), 0)
      INTO v_old_qty
      FROM public.inventory_balances
     WHERE product_id = v_po_line.product_id;
    SELECT cost INTO v_old_cost
      FROM public.products
     WHERE id = v_po_line.product_id
     FOR UPDATE;

    UPDATE public.products
       SET cost = CASE
         WHEN v_old_qty + v_line.quantity = 0 THEN v_po_line.unit_cost
         ELSE round(((v_old_cost * v_old_qty) + (v_po_line.unit_cost * v_line.quantity))
           / (v_old_qty + v_line.quantity), 2)
       END
     WHERE id = v_po_line.product_id;

    INSERT INTO public.inventory_balances(product_id, location_id, quantity_on_hand, quantity_reserved)
      VALUES(v_po_line.product_id, v_po.location_id, v_line.quantity, 0)
      ON CONFLICT(product_id, location_id) DO UPDATE
        SET quantity_on_hand = public.inventory_balances.quantity_on_hand + EXCLUDED.quantity_on_hand,
            updated_at = now();

    UPDATE public.erp_purchase_order_lines
       SET quantity_received = quantity_received + v_line.quantity
     WHERE id = v_line.line_id;

    INSERT INTO public.inventory_movements(product_id, location_id, quantity_change, movement_type, reason_code, reference_id)
      VALUES(v_po_line.product_id, v_po.location_id, v_line.quantity, 'PO_RECEIPT', 'PURCHASE_ORDER', p_purchase_order_id);
  END LOOP;

  SELECT bool_and(quantity_received >= quantity_ordered)
    INTO v_total_received
    FROM public.erp_purchase_order_lines
   WHERE purchase_order_id = p_purchase_order_id;

  UPDATE public.erp_purchase_orders
     SET total = total + v_overage_cost,
         status = CASE WHEN v_total_received THEN 'received' ELSE 'order_sent' END,
         actual_receipt_date = CASE
           WHEN v_total_received THEN COALESCE(actual_receipt_date, current_date)
           ELSE actual_receipt_date
         END
   WHERE id = p_purchase_order_id;

  RETURN jsonb_build_object(
    'purchase_order_id', p_purchase_order_id,
    'fully_received', v_total_received,
    'overage_amount', v_overage_cost
  );
END;
$$;

REVOKE ALL ON FUNCTION public.erp_receive_purchase_order(uuid,jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.erp_receive_purchase_order(uuid,jsonb) TO authenticated;

