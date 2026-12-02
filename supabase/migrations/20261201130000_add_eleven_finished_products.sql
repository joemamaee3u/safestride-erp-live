-- Add eleven stocked, sellable outdoor products without BOM components.
-- The live storefront currently exposes fourteen finished products; these bring it to twenty-five.
INSERT INTO public.products (sku, name, category, barcode, price, cost, reorder_point, lead_time_days, is_active)
VALUES
  ('IER-309','Ridgecrest 3P Backpacking Tent','Camping','8100000000309',349.00,155.00,8,18,true),
  ('IER-310','Summit 65L Trek Pack','Packs & Bags','8100000000310',219.00,92.00,8,14,true),
  ('IER-311','Driftwood 30F Down Sleeping Bag','Sleeping Gear','8100000000311',299.00,128.00,7,18,true),
  ('IER-312','CloudRest Insulated Sleeping Pad','Sleeping Gear','8100000000312',139.00,58.00,10,14,true),
  ('IER-313','EmberLite Backpacking Stove','Camp Kitchen','8100000000313',79.00,32.00,12,12,true),
  ('IER-314','Granite Peak Cookware Set','Camp Kitchen','8100000000314',89.00,36.00,10,12,true),
  ('IER-315','ClearFlow Squeeze Water Filter','Hydration','8100000000315',49.00,17.00,14,9,true),
  ('IER-316','Traverse Insulated Mug','Hydration','8100000000316',28.00,9.00,18,9,true),
  ('IER-317','Beacon 500 Camp Lantern','Lighting','8100000000317',64.00,24.00,10,9,true),
  ('IER-318','TrailHaven Folding Camp Chair','Camping','8100000000318',84.00,34.00,12,14,true),
  ('IER-319','Alpine Sky Ultralight Tarp','Camping','8100000000319',119.00,48.00,10,14,true)
ON CONFLICT (sku) DO UPDATE SET
  name = EXCLUDED.name,
  category = EXCLUDED.category,
  barcode = EXCLUDED.barcode,
  price = EXCLUDED.price,
  cost = EXCLUDED.cost,
  reorder_point = EXCLUDED.reorder_point,
  lead_time_days = EXCLUDED.lead_time_days,
  is_active = true;

WITH stock(sku, location_name, quantity) AS (VALUES
  ('IER-309','Provo Trail Lab',9),('IER-309','Salt Lake Showroom',6),('IER-309','Utah Fulfillment Hub',24),
  ('IER-310','Provo Trail Lab',11),('IER-310','Salt Lake Showroom',8),('IER-310','Utah Fulfillment Hub',30),
  ('IER-311','Provo Trail Lab',8),('IER-311','Salt Lake Showroom',6),('IER-311','Utah Fulfillment Hub',22),
  ('IER-312','Provo Trail Lab',10),('IER-312','Salt Lake Showroom',8),('IER-312','Utah Fulfillment Hub',25),
  ('IER-313','Provo Trail Lab',12),('IER-313','Salt Lake Showroom',9),('IER-313','Utah Fulfillment Hub',28),
  ('IER-314','Provo Trail Lab',14),('IER-314','Salt Lake Showroom',10),('IER-314','Utah Fulfillment Hub',34),
  ('IER-315','Provo Trail Lab',16),('IER-315','Salt Lake Showroom',12),('IER-315','Utah Fulfillment Hub',40),
  ('IER-316','Provo Trail Lab',20),('IER-316','Salt Lake Showroom',14),('IER-316','Utah Fulfillment Hub',48),
  ('IER-317','Provo Trail Lab',9),('IER-317','Salt Lake Showroom',7),('IER-317','Utah Fulfillment Hub',24),
  ('IER-318','Provo Trail Lab',12),('IER-318','Salt Lake Showroom',8),('IER-318','Utah Fulfillment Hub',30),
  ('IER-319','Provo Trail Lab',14),('IER-319','Salt Lake Showroom',10),('IER-319','Utah Fulfillment Hub',36)
)
INSERT INTO public.inventory_balances (product_id, location_id, quantity_on_hand, quantity_reserved)
SELECT p.id, l.id, s.quantity, 0
  FROM stock s
  JOIN public.products p ON p.sku = s.sku
  JOIN public.locations l ON l.name = s.location_name AND l.is_active
ON CONFLICT (product_id, location_id) DO NOTHING;

INSERT INTO public.erp_supplier_products (supplier_id, product_id, quoted_cost, quoted_lead_time_days, is_preferred)
SELECT s.id, p.id, p.cost, COALESCE(p.lead_time_days, s.quoted_lead_time_days), true
  FROM public.erp_suppliers s
  CROSS JOIN public.products p
 WHERE s.supplier_code = 'SUP-IER'
   AND p.sku IN ('IER-309','IER-310','IER-311','IER-312','IER-313','IER-314','IER-315','IER-316','IER-317','IER-318','IER-319')
ON CONFLICT (supplier_id, product_id) DO UPDATE SET
  quoted_cost = EXCLUDED.quoted_cost,
  quoted_lead_time_days = EXCLUDED.quoted_lead_time_days,
  is_preferred = true;

