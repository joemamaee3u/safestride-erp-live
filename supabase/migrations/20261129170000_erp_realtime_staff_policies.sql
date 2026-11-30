-- Allow authenticated staff to receive ERP inventory changes over Supabase Realtime.
-- The application reads these tables through staff-checked RPCs; matching SELECT
-- policies are also required for Realtime to deliver postgres_changes events.

ALTER TABLE public.inventory_balances ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS inventory_balances_staff_read ON public.inventory_balances;
CREATE POLICY inventory_balances_staff_read
  ON public.inventory_balances
  FOR SELECT
  TO authenticated
  USING (private.is_staff((select auth.uid())));
GRANT SELECT ON public.inventory_balances TO authenticated;

ALTER TABLE public.inventory_movements ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS inventory_movements_staff_read ON public.inventory_movements;
CREATE POLICY inventory_movements_staff_read
  ON public.inventory_movements
  FOR SELECT
  TO authenticated
  USING (private.is_staff((select auth.uid())));
GRANT SELECT ON public.inventory_movements TO authenticated;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    IF NOT EXISTS (
      SELECT 1 FROM pg_publication_tables
      WHERE pubname = 'supabase_realtime'
        AND schemaname = 'public'
        AND tablename = 'inventory_balances'
    ) THEN
      EXECUTE 'ALTER PUBLICATION supabase_realtime ADD TABLE public.inventory_balances';
    END IF;

    IF NOT EXISTS (
      SELECT 1 FROM pg_publication_tables
      WHERE pubname = 'supabase_realtime'
        AND schemaname = 'public'
        AND tablename = 'inventory_movements'
    ) THEN
      EXECUTE 'ALTER PUBLICATION supabase_realtime ADD TABLE public.inventory_movements';
    END IF;
  END IF;
END
$$;
