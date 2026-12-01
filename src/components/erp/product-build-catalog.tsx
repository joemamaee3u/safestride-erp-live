import { PackageCheck } from "lucide-react";
import productSheet from "@/assets/ier-product-contact-sheet.png";
import { ErrorState, LoadingState } from "@/components/erp/data-state";
import { Card, CardContent } from "@/components/ui/card";
import { useErpModule, useStorefrontCatalog, type ErpProduct } from "@/lib/erp-api";

type Obj = Record<string, unknown>;
type ProductionData = { bom?: Obj[] };

const PRODUCT_PHOTO_INDEX: Record<string, number> = {
  "SSF-101": 0,
  "SSF-102": 1,
  "SSF-103": 2,
  "SSF-104": 3,
  "IER-301": 4,
  "IER-302": 5,
  "IER-303": 6,
  "IER-304": 7,
  "IER-305": 8,
  "IER-306": 9,
  "IER-307": 10,
  "CMP-220": 11,
  "SSF-105": 12,
  "IER-308": 13,
};

function productName(product: ErpProduct) {
  return String(product.name ?? product.product_name ?? "Product");
}

function ProductPhoto({ product }: { product: ErpProduct }) {
  const index = PRODUCT_PHOTO_INDEX[product.sku] ?? 12;
  const column = index % 4;
  const row = Math.floor(index / 4);

  return (
    <div
      role="img"
      aria-label={"Photo of " + productName(product)}
      className="aspect-[4/3] w-full bg-[#f3efe8] bg-no-repeat"
      style={{
        backgroundImage: "url(" + productSheet + ")",
        backgroundSize: "400% 400%",
        backgroundPosition: (column / 3) * 100 + "% " + (row / 3) * 100 + "%",
      }}
    />
  );
}

export function ProductBuildCatalog() {
  const catalogQuery = useStorefrontCatalog();
  const productionQuery = useErpModule<ProductionData>("production");

  if (catalogQuery.isPending || productionQuery.isPending) {
    return <LoadingState label="Loading products and build components…" />;
  }
  if (catalogQuery.error) return <ErrorState error={catalogQuery.error} />;
  if (productionQuery.error) return <ErrorState error={productionQuery.error} />;

  const uniqueProducts = new Map<string, ErpProduct>();
  for (const product of catalogQuery.data ?? []) {
    uniqueProducts.set(String(product.product_id ?? product.id), product);
  }
  const products = [...uniqueProducts.values()].sort((a, b) =>
    productName(a).localeCompare(productName(b)),
  );

  const componentsByParent = new Map<string, Obj[]>();
  for (const component of productionQuery.data?.bom ?? []) {
    const parentSku = String(component["parent_sku"] ?? "");
    const rows = componentsByParent.get(parentSku) ?? [];
    rows.push(component);
    componentsByParent.set(parentSku, rows);
  }

  const productsWithBom = products.filter((product) => componentsByParent.has(product.sku)).length;

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 font-display text-xl font-bold">
            <PackageCheck className="size-5 text-lime-foreground" />
            Products &amp; components
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Every item in the customer catalog, with the components needed to build one finished unit.
          </p>
        </div>
        <div className="flex flex-wrap gap-2 text-sm">
          <span className="rounded-full border bg-card px-3 py-1.5 font-medium">
            {products.length} sellable products
          </span>
          <span className="rounded-full border bg-card px-3 py-1.5 font-medium">
            {productsWithBom} with a bill of materials
          </span>
        </div>
      </div>

      {products.length === 0 ? (
        <div className="rounded-xl border border-dashed bg-card p-8 text-center text-sm text-muted-foreground">
          No sellable products are in the customer catalog.
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {products.map((product) => {
            const components = componentsByParent.get(product.sku) ?? [];
            return (
              <Card key={product.id} className="overflow-hidden shadow-card">
                <ProductPhoto product={product} />
                <CardContent className="p-4">
                  <p className="text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">
                    {product.sku}
                  </p>
                  <h3 className="mt-1 min-h-12 font-display text-lg font-bold leading-snug">
                    {productName(product)}
                  </h3>
                  <div className="mt-3 border-t pt-3">
                    <h4 className="text-sm font-semibold">Components per finished product</h4>
                    {components.length > 0 ? (
                      <ul className="mt-2 list-disc space-y-1.5 pl-5 text-sm text-muted-foreground">
                        {components.map((component, index) => (
                          <li key={String(component["component_sku"]) + "-" + index}>
                            <span className="font-medium text-foreground">
                              {String(component["component_sku"] ?? "")}
                            </span>
                            {" · " + String(component["component_name"] ?? "Component")}
                            {" × " + String(component["quantity_per"] ?? 0)}
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <p className="mt-2 text-sm text-muted-foreground">
                        No component BOM recorded; stocked as a finished product.
                      </p>
                    )}
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}
    </section>
  );
}
