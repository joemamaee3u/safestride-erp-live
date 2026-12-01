import { createFileRoute } from "@tanstack/react-router";
import { Boxes, Factory, ShoppingCart, TrendingUp, BarChart3 } from "lucide-react";
import { PageHeader } from "@/components/erp/page-parts";
import { DataRow, DataTable, ErrorState, LoadingState, money, shortDate } from "@/components/erp/data-state";
import { ProductBuildCatalog } from "@/components/erp/product-build-catalog";
import { useErpModule } from "@/lib/erp-api";
import { pageMeta } from "@/lib/seo";

export const Route = createFileRoute("/erp/reports")({
  head: () => ({
    meta: pageMeta(
      "Manager Reports — IER ERP",
      "Sales, inventory, production, supplier performance, and product build components.",
    ),
  }),
  component: ReportsPage,
});

type Obj = Record<string, any>;

function ReportsPage() {
  const query = useErpModule<{ dashboard: Obj; financials: Obj; manager: Obj }>("reports");
  if (query.isPending) return <LoadingState />;
  if (query.error) return <ErrorState error={query.error} />;

  const manager = query.data?.manager ?? {};
  return (
    <>
      <PageHeader
        icon={BarChart3}
        title="Manager Reports"
        description="Live sales trends, best sellers, stock exposure, production quality, and supplier delivery."
      />
      <div className="grid gap-5 xl:grid-cols-2">
        <section className="rounded-xl border bg-card p-4">
          <h2 className="mb-3 flex items-center gap-2 font-semibold">
            <TrendingUp className="size-4 text-lime" />
            Sales by day · last 30 days
          </h2>
          <DataTable columns={["Day", "Orders", "Sales"]} empty={!manager.sales_by_day?.length}>
            {(manager.sales_by_day ?? []).map((row: Obj, index: number) => (
              <DataRow key={index} values={[shortDate(row.day), row.orders, money(row.sales)]} />
            ))}
          </DataTable>
        </section>

        <section className="rounded-xl border bg-card p-4">
          <h2 className="mb-3 flex items-center gap-2 font-semibold">
            <ShoppingCart className="size-4 text-lime" />
            Top selling items
          </h2>
          <DataTable columns={["SKU", "Item", "Units", "Revenue"]} empty={!manager.top_items?.length}>
            {(manager.top_items ?? []).map((row: Obj, index: number) => (
              <DataRow
                key={index}
                values={[row.sku, row.product_name, row.units, money(row.revenue)]}
              />
            ))}
          </DataTable>
        </section>

        <section className="rounded-xl border bg-card p-4">
          <h2 className="mb-3 flex items-center gap-2 font-semibold">
            <Boxes className="size-4 text-lime" />
            Low stock &amp; order suggestions
          </h2>
          <DataTable
            columns={["SKU", "Item", "Available", "Suggested", "Order by"]}
            empty={!manager.low_stock?.length}
          >
            {(manager.low_stock ?? []).map((row: Obj, index: number) => (
              <DataRow
                key={index}
                values={[
                  row.sku,
                  row.product_name,
                  row.available,
                  row.suggested_order_quantity,
                  shortDate(row.order_by),
                ]}
              />
            ))}
          </DataTable>
        </section>

        <section className="rounded-xl border bg-card p-4">
          <h2 className="mb-3 flex items-center gap-2 font-semibold">
            <Boxes className="size-4 text-lime" />
            Inventory by location
          </h2>
          <DataTable
            columns={["Location", "Units", "Inventory value"]}
            empty={!manager.inventory_by_location?.length}
          >
            {(manager.inventory_by_location ?? []).map((row: Obj, index: number) => (
              <DataRow
                key={index}
                values={[row.location, row.units, money(row.value)]}
              />
            ))}
          </DataTable>
        </section>

        <section className="rounded-xl border bg-card p-4">
          <h2 className="mb-3 flex items-center gap-2 font-semibold">
            <Factory className="size-4 text-lime" />
            Production quality · last 30 days
          </h2>
          <DataTable
            columns={["SKU", "Item", "Status", "Yield", "Scrap", "Cycle minutes"]}
            empty={!manager.production?.length}
          >
            {(manager.production ?? []).map((row: Obj, index: number) => (
              <DataRow
                key={index}
                values={[
                  row.sku,
                  row.product_name,
                  row.status,
                  String(row.yield_percent) + "%",
                  String(row.scrap_rate) + "%",
                  row.cycle_minutes ?? "—",
                ]}
              />
            ))}
          </DataTable>
        </section>

        <section className="rounded-xl border bg-card p-4">
          <h2 className="mb-3 flex items-center gap-2 font-semibold">
            <TrendingUp className="size-4 text-lime" />
            Supplier performance
          </h2>
          <DataTable
            columns={["Supplier", "On time", "Fill rate", "Owed", "Rating"]}
            empty={!manager.supplier_performance?.length}
          >
            {(manager.supplier_performance ?? []).map((row: Obj, index: number) => (
              <DataRow
                key={index}
                values={[
                  row.supplier,
                  String(row.on_time_rate) + "%",
                  String(row.fill_rate) + "%",
                  money(row.owed),
                  row.rating,
                ]}
              />
            ))}
          </DataTable>
        </section>
      </div>
      <ProductBuildCatalog />
    </>
  );
}
