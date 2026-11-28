-- Align the movement-type constraint with the transaction RPCs used by the ERP.
-- Existing movement history is preserved.
ALTER TABLE public.inventory_movements
  DROP CONSTRAINT IF EXISTS inventory_movements_movement_type_check;

ALTER TABLE public.inventory_movements
  ADD CONSTRAINT inventory_movements_movement_type_check
  CHECK (movement_type IN (
    'INITIAL_STOCK',
    'SALE',
    'SALE_BOM',
    'RETURN',
    'RETURN_RESTOCK',
    'TRANSFER_IN',
    'TRANSFER_OUT',
    'ADJUSTMENT',
    'PURCHASE_RECEIPT',
    'PO_RECEIPT',
    'PRODUCTION_CONSUMPTION',
    'PRODUCTION_COMPLETION',
    'PRODUCTION_ISSUE',
    'PRODUCTION_RECEIPT',
    'EXCHANGE_OUT',
    'CYCLE_COUNT',
    'SCRAP'
  ));

-- A quarantined return remains in the return history, with its reason and disposition.
-- It is not a stock movement because it does not increase or decrease sellable on-hand.
CREATE OR REPLACE FUNCTION public.erp_process_return(
  p_sale_id uuid, p_product_id uuid, p_quantity integer, p_disposition text, p_reason_code text,
  p_exchange_product_id uuid DEFAULT NULL, p_exchange_quantity integer DEFAULT 0
)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_user uuid := private.erp_require_staff();
  v_sale public.pos_sales%ROWTYPE;
  v_original record;
  v_product record;
  v_return uuid;
  v_return_no bigint;
  v_previously_returned integer;
  v_unit_net numeric(14,4);
  v_return_subtotal numeric(14,2);
  v_return_tax numeric(14,2);
  v_refund numeric(14,2);
  v_exchange numeric(14,2) := 0;
  v_exchange_tax numeric(14,2) := 0;
  v_on_hand integer;
  v_reserved integer;
BEGIN
  IF p_quantity IS NULL OR p_quantity <= 0 THEN RAISE EXCEPTION 'Return quantity must be positive.'; END IF;
  IF p_disposition NOT IN ('restock','quarantine') THEN RAISE EXCEPTION 'Choose restock or quarantine for the returned item.'; END IF;
  IF NULLIF(trim(p_reason_code),'') IS NULL THEN RAISE EXCEPTION 'Choose a return reason.'; END IF;
  SELECT * INTO v_sale FROM public.pos_sales WHERE id = p_sale_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Original receipt not found.'; END IF;
  SELECT l.product_id,l.quantity,l.unit_price,l.unit_cost INTO v_original
    FROM public.pos_sale_lines l WHERE l.sale_id = p_sale_id AND l.product_id = p_product_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'That item is not on the original receipt.'; END IF;
  SELECT COALESCE(sum(rl.quantity),0)::integer INTO v_previously_returned
    FROM public.erp_return_lines rl JOIN public.erp_returns r ON r.id = rl.return_id
   WHERE r.original_sale_id = p_sale_id AND rl.product_id = p_product_id AND rl.disposition <> 'exchange_out';
  IF v_previously_returned + p_quantity > v_original.quantity THEN RAISE EXCEPTION 'Return quantity exceeds the original sale.'; END IF;
  v_unit_net := v_original.unit_price * (1 - CASE WHEN v_sale.subtotal = 0 THEN 0 ELSE v_sale.discount / v_sale.subtotal END);
  v_return_subtotal := round(v_unit_net * p_quantity,2);
  v_return_tax := round(v_return_subtotal * v_sale.tax_rate,2);
  v_refund := v_return_subtotal + v_return_tax;
  IF p_exchange_product_id IS NOT NULL THEN
    IF p_exchange_quantity IS NULL OR p_exchange_quantity <= 0 THEN RAISE EXCEPTION 'Enter a positive exchange quantity.'; END IF;
    SELECT id,price,cost,is_active INTO v_product FROM public.products WHERE id = p_exchange_product_id FOR SHARE;
    IF NOT FOUND OR NOT v_product.is_active THEN RAISE EXCEPTION 'Exchange product is unavailable.'; END IF;
    SELECT quantity_on_hand,quantity_reserved INTO v_on_hand,v_reserved FROM public.inventory_balances
      WHERE product_id = p_exchange_product_id AND location_id = v_sale.location_id FOR UPDATE;
    IF COALESCE(v_on_hand,0)-COALESCE(v_reserved,0) < p_exchange_quantity THEN RAISE EXCEPTION 'Not enough stock for the exchange item.'; END IF;
    v_exchange := round(v_product.price * p_exchange_quantity,2);
    v_exchange_tax := round(v_exchange * v_sale.tax_rate,2);
  END IF;
  INSERT INTO public.erp_returns(original_sale_id,location_id,customer_id,created_by,kind,reason_code,refund_amount,exchange_amount)
    VALUES (p_sale_id,v_sale.location_id,v_sale.customer_id,v_user,CASE WHEN p_exchange_product_id IS NULL THEN 'refund' ELSE 'exchange' END,
      trim(p_reason_code),v_refund,v_exchange+v_exchange_tax)
    RETURNING id,return_number INTO v_return,v_return_no;
  INSERT INTO public.erp_return_lines(return_id,product_id,quantity,disposition,unit_price,unit_cost)
    VALUES (v_return,p_product_id,p_quantity,p_disposition,v_original.unit_price,v_original.unit_cost);
  IF p_disposition = 'restock' THEN
    INSERT INTO public.inventory_balances(product_id,location_id,quantity_on_hand,quantity_reserved)
      VALUES (p_product_id,v_sale.location_id,p_quantity,0)
      ON CONFLICT (product_id,location_id) DO UPDATE
        SET quantity_on_hand = public.inventory_balances.quantity_on_hand + EXCLUDED.quantity_on_hand, updated_at = now();
    INSERT INTO public.inventory_movements(product_id,location_id,quantity_change,movement_type,reason_code,reference_id)
      VALUES (p_product_id,v_sale.location_id,p_quantity,'RETURN_RESTOCK',trim(p_reason_code),v_return);
  ELSE
    -- Quarantine is recorded on the return line. It does not change sellable on-hand,
    -- so it should not create a zero-quantity inventory movement.
    NULL;
  END IF;
  INSERT INTO public.erp_ledger_entries(source_type,source_id,location_id,account,debit,credit)
    VALUES ('return',v_return,v_sale.location_id,'Sales returns',v_return_subtotal,0),
           ('return',v_return,v_sale.location_id,'Sales tax payable',v_return_tax,0),
           ('return',v_return,v_sale.location_id,'Cash',0,v_refund);
  IF p_disposition = 'restock' THEN
    INSERT INTO public.erp_ledger_entries(source_type,source_id,location_id,account,debit,credit)
      VALUES ('return',v_return,v_sale.location_id,'Inventory',round(v_original.unit_cost*p_quantity,2),0),
             ('return',v_return,v_sale.location_id,'Cost of goods sold',0,round(v_original.unit_cost*p_quantity,2));
  END IF;
  IF p_exchange_product_id IS NOT NULL THEN
    INSERT INTO public.erp_return_lines(return_id,product_id,quantity,disposition,unit_price,unit_cost)
      VALUES (v_return,p_exchange_product_id,p_exchange_quantity,'exchange_out',v_product.price,v_product.cost);
    UPDATE public.inventory_balances SET quantity_on_hand = quantity_on_hand-p_exchange_quantity,updated_at=now()
      WHERE product_id=p_exchange_product_id AND location_id=v_sale.location_id;
    INSERT INTO public.inventory_movements(product_id,location_id,quantity_change,movement_type,reason_code,reference_id)
      VALUES (p_exchange_product_id,v_sale.location_id,-p_exchange_quantity,'EXCHANGE_OUT','CUSTOMER_EXCHANGE',v_return);
    INSERT INTO public.erp_ledger_entries(source_type,source_id,location_id,account,debit,credit)
      VALUES ('exchange',v_return,v_sale.location_id,'Cash',v_exchange+v_exchange_tax,0),
             ('exchange',v_return,v_sale.location_id,'Sales revenue',0,v_exchange),
             ('exchange',v_return,v_sale.location_id,'Sales tax payable',0,v_exchange_tax),
             ('exchange',v_return,v_sale.location_id,'Cost of goods sold',round(v_product.cost*p_exchange_quantity,2),0),
             ('exchange',v_return,v_sale.location_id,'Inventory',0,round(v_product.cost*p_exchange_quantity,2));
  END IF;
  RETURN jsonb_build_object('return_id',v_return,'return_number',v_return_no,'refund_amount',v_refund,
    'exchange_amount',v_exchange+v_exchange_tax,'net_customer_credit',v_refund-(v_exchange+v_exchange_tax),'kind',
    CASE WHEN p_exchange_product_id IS NULL THEN 'refund' ELSE 'exchange' END);
END;
$$;
REVOKE ALL ON FUNCTION public.erp_process_return(uuid,uuid,integer,text,text,uuid,integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.erp_process_return(uuid,uuid,integer,text,text,uuid,integer) TO authenticated;
