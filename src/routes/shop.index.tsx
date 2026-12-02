import { useMemo, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowRight, Search, Shirt, ShoppingBag } from "lucide-react";
import heroImg from "@/assets/ier-camping-hero.png";
import productSheet from "@/assets/ier-product-contact-sheet.png";
import ridgecrestTentImg from "@/assets/ier-product-ier-309.jpg";
import summitPackImg from "@/assets/ier-product-ier-310.jpg";
import driftwoodBagImg from "@/assets/ier-product-ier-311.jpg";
import cloudrestPadImg from "@/assets/ier-product-ier-312.jpg";
import emberliteStoveImg from "@/assets/ier-product-ier-313.jpg";
import graniteCookwareImg from "@/assets/ier-product-ier-314.jpg";
import clearflowFilterImg from "@/assets/ier-product-ier-315.jpg";
import traverseMugImg from "@/assets/ier-product-ier-316.jpg";
import beaconLanternImg from "@/assets/ier-product-ier-317.jpg";
import trailhavenChairImg from "@/assets/ier-product-ier-318.jpg";
import alpineTarpImg from "@/assets/ier-product-ier-319.jpg";
import { LoadingState, ErrorState } from "@/components/erp/data-state";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useStoreLocations, useStorefrontCatalog, type ErpProduct } from "@/lib/erp-api";
import { pageMeta } from "@/lib/seo";
import { PRODUCT_CATEGORIES } from "@/lib/catalog";
import { cn } from "@/lib/utils";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useStoreCart, type ClothingSize } from "@/lib/store-cart";

export const Route = createFileRoute("/shop/")({
  head: () => ({
    meta: pageMeta("IER Outdoor Gear & Apparel", "Shop trail, camping, hiking, and outdoor essentials from IER."),
  }),
  component: CatalogPage,
});

const CLOTHING_SIZES: ClothingSize[] = ["Small", "Medium", "Large"];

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

const PRODUCT_PHOTOS: Record<string, string> = {
  "IER-309": ridgecrestTentImg,
  "IER-310": summitPackImg,
  "IER-311": driftwoodBagImg,
  "IER-312": cloudrestPadImg,
  "IER-313": emberliteStoveImg,
  "IER-314": graniteCookwareImg,
  "IER-315": clearflowFilterImg,
  "IER-316": traverseMugImg,
  "IER-317": beaconLanternImg,
  "IER-318": trailhavenChairImg,
  "IER-319": alpineTarpImg,
};

function ProductPhoto({ product, className }: { product: ErpProduct; className?: string }) {
  const photo = PRODUCT_PHOTOS[product.sku];
  if (photo) {
    return <img src={photo} alt={product.name} className={cn("h-full w-full object-cover", className)} />;
  }

  const index = PRODUCT_PHOTO_INDEX[product.sku] ?? 12;
  const column = index % 4;
  const row = Math.floor(index / 4);

  return (
    <div
      role="img"
      aria-label={product.name}
      className={cn("bg-no-repeat", className)}
      style={{
        backgroundImage: `url(${productSheet})`,
        backgroundSize: "400% 400%",
        backgroundPosition: `${(column / 3) * 100}% ${(row / 3) * 100}%`,
      }}
    />
  );
}

function CatalogPage() {
  const [category, setCategory] = useState("All");
  const [search, setSearch] = useState("");
  const [selectedProduct, setSelectedProduct] = useState<ErpProduct | null>(null);
  const [selectedSizes, setSelectedSizes] = useState<Record<string, ClothingSize>>({});
  const { lines: cart, setLines: setCartLines, pickupLocationId, setPickupLocationId } = useStoreCart();
  const q = useStorefrontCatalog();
  const locationsQuery = useStoreLocations();
  const products = q.data ?? [];
  const stores = locationsQuery.data ?? [];

  const visible = useMemo(() => {
    const byId = new Map<string, ErpProduct[]>();
    for (const product of products) {
      const rows = byId.get(product.id) ?? [];
      rows.push(product);
      byId.set(product.id, rows);
    }
    return [...byId.values()]
      .map((rows) => rows[0]!)
      .filter(
        (product) =>
          (category === "All" || product.category === category) &&
          `${product.name} ${product.sku}`.toLowerCase().includes(search.toLowerCase()),
      );
  }, [products, category, search]);

  const selectedAvailability = selectedProduct
    ? products
        .filter((product) => product.id === selectedProduct.id)
        .reduce((sum, product) => sum + Number(product.quantity_available), 0)
    : 0;

  const productStockByLocation = (product: ErpProduct) => stores.map((store) => ({
    store,
    available: products
      .filter((row) => row.id === product.id && row.location_id === store.id)
      .reduce((sum, row) => sum + Number(row.quantity_available ?? 0), 0),
  }));
  const selectedStoreInventory = selectedProduct ? productStockByLocation(selectedProduct) : [];
  const requiresSize = (product: ErpProduct) => product.category.toLowerCase() === "clothing";

  const addToCart = (product: ErpProduct, locationId: string) => {
    const size = requiresSize(product) ? selectedSizes[product.id] : undefined;
    if (requiresSize(product) && !size) return;
    setPickupLocationId(locationId);
    setCartLines((current) => {
      const existing = current.find((line) => line.product_id === product.id && line.size === size);
      return existing
        ? current.map((line) =>
            line.product_id === product.id && line.size === size
              ? { ...line, quantity: line.quantity + 1 }
              : line,
          )
        : [...current, { product_id: product.id, quantity: 1, ...(size ? { size } : {}) }];
    });
    setSelectedProduct(null);
  };

  return (
    <>
      <section className="relative overflow-hidden bg-navy text-navy-foreground">
        <img
          src={heroImg}
          alt="Friends camping together in a mountain meadow at sunset"
          className="absolute inset-0 h-full w-full object-cover object-right opacity-90"
        />
        <div className="absolute inset-0 bg-gradient-to-r from-navy via-navy/80 to-transparent" />
        <div className="relative mx-auto max-w-7xl px-4 py-20 md:px-8 md:py-32">
          <p className="text-sm font-semibold uppercase tracking-[.2em] text-lime">
            Find your next trail.
          </p>
          <h1 className="mt-4 max-w-xl text-4xl font-black leading-tight md:text-6xl">
            Gear for the miles beyond.
          </h1>
          <p className="mt-5 max-w-md text-navy-foreground/80">
            Camping, hiking, footwear, apparel, and outdoor essentials for your next adventure.
          </p>
          <Button className="mt-8" variant="lime" size="xl" asChild>
            <a href="#catalog">
              Explore outdoor gear <ArrowRight />
            </a>
          </Button>
        </div>
      </section>

      <section id="catalog" className="mx-auto max-w-7xl px-4 py-12 md:px-8">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h2 className="text-3xl font-bold">Shop all</h2>
            <p className="mt-1 text-muted-foreground">
              Thoughtful gear for the trail, campsite, and everywhere between.
            </p>
          </div>
          <div className="flex gap-3">
            <div className="relative">
              <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                className="pl-9"
                placeholder="Search gear"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
              />
            </div>
            <Button variant="outline" asChild>
              <Link to="/shop/account">My account</Link>
            </Button>
          </div>
        </div>

        <div className="mt-6 flex flex-wrap gap-2">
          {["All", ...PRODUCT_CATEGORIES].map((item) => (
            <button
              key={item}
              type="button"
              onClick={() => setCategory(item)}
              aria-pressed={category === item}
              className={cn(
                "rounded-full border px-4 py-2 text-sm font-medium transition-colors",
                category === item
                  ? "border-navy bg-navy text-navy-foreground"
                  : "bg-card hover:border-lime hover:bg-lime-soft",
              )}
            >
              {item}
            </button>
          ))}
        </div>

        {q.isPending ? (
          <div className="mt-8">
            <LoadingState label="Loading outdoor gear…" />
          </div>
        ) : q.error ? (
          <div className="mt-8">
            <ErrorState error={q.error} />
          </div>
        ) : visible.length === 0 ? (
          <div className="mt-8 rounded-xl border border-dashed p-10 text-center">
            <Shirt className="mx-auto mb-3 size-8 text-muted-foreground" />
            <div className="font-semibold">No matching products</div>
            <p className="mt-1 text-sm text-muted-foreground">
              Try another search or category.
            </p>
          </div>
        ) : (
          <div className="mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {visible.map((product) => {
              const storeInventory = productStockByLocation(product);
              const available = storeInventory.reduce((sum, row) => sum + row.available, 0);

              return (
                <article
                  key={product.id}
                  className="group overflow-hidden rounded-2xl border bg-card shadow-sm transition-shadow hover:shadow-card"
                >
                  <div className="relative overflow-hidden bg-[#f3efe8]">
                    <ProductPhoto
                      product={product}
                      className="aspect-[4/3] w-full transition-transform duration-500 group-hover:scale-105"
                    />
                    {available > 0 && (
                      <span className="absolute left-3 top-3 rounded-full bg-white/90 px-3 py-1 text-xs font-semibold text-foreground shadow-sm">
                        In stock
                      </span>
                    )}
                  </div>
                  <div className="p-4">
                    <p className="text-xs font-semibold uppercase tracking-[0.14em] text-lime-foreground">
                      {product.category}
                    </p>
                    <h3 className="mt-2 min-h-12 font-display text-lg font-bold leading-snug">
                      {product.name}
                    </h3>
                    {requiresSize(product) && (
                      <Select
                        value={selectedSizes[product.id] ?? ""}
                        onValueChange={(value) => setSelectedSizes((current) => ({ ...current, [product.id]: value as ClothingSize }))}
                      >
                        <SelectTrigger className="mt-3 w-full" aria-label={"Choose a size for " + product.name}>
                          <SelectValue placeholder="Choose a size" />
                        </SelectTrigger>
                        <SelectContent>
                          {CLOTHING_SIZES.map((size) => <SelectItem key={size} value={size}>{size}</SelectItem>)}
                        </SelectContent>
                      </Select>
                    )}
                    <div className="mt-3 rounded-xl bg-muted/30 p-3 text-sm">
                      <p className="mb-1 font-semibold">Pickup inventory</p>
                      {locationsQuery.isPending ? (
                        <p className="text-muted-foreground">Loading store quantities…</p>
                      ) : locationsQuery.error ? (
                        <p className="text-destructive">Store quantities could not be loaded.</p>
                      ) : storeInventory.length === 0 ? (
                        <p className="text-muted-foreground">No pickup locations available.</p>
                      ) : (
                        <ul className="space-y-1">
                          {storeInventory.map(({ store, available: storeQty }) => (
                            <li key={store.id} className="flex justify-between gap-3">
                              <span>{store.name}</span>
                              <span className="font-medium">{storeQty} available</span>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                    <div className="mt-3 flex items-center justify-between border-t pt-3">
                      <span className="text-xl font-bold">${Number(product.price).toFixed(2)}</span>
                      <Button
                        variant="lime"
                        size="sm"
                        aria-label={"Select " + product.name + " for pickup"}
                        onClick={() => setSelectedProduct(product)}
                      >
                        <ShoppingBag /> Select for pickup
                      </Button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      <Dialog
        open={!!selectedProduct}
        onOpenChange={(open) => {
          if (!open) setSelectedProduct(null);
        }}
      >
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
          {selectedProduct && (
            <>
              <DialogHeader>
                <DialogTitle>{selectedProduct.name}</DialogTitle>
                <DialogDescription>
                  {selectedProduct.category} · {selectedProduct.sku}
                </DialogDescription>
              </DialogHeader>
              <div className="grid gap-5 sm:grid-cols-2 sm:items-center">
                <ProductPhoto
                  product={selectedProduct}
                  className="aspect-square w-full rounded-xl bg-[#f3efe8]"
                />
                <div>
                  <p className="text-2xl font-bold">
                    ${Number(selectedProduct.price).toFixed(2)}
                  </p>
                  <p className="mt-3 text-sm text-muted-foreground">
                    {selectedAvailability} available across our stores. Choose a pickup location below. Any shortfall may be backordered.
                  </p>
                  {requiresSize(selectedProduct) && (
                    <div className="mt-4">
                      <p className="mb-2 text-sm font-medium">Choose a size</p>
                      <Select
                        value={selectedSizes[selectedProduct.id] ?? ""}
                        onValueChange={(value) => setSelectedSizes((current) => ({ ...current, [selectedProduct.id]: value as ClothingSize }))}
                      >
                        <SelectTrigger aria-label={"Choose a size for " + selectedProduct.name}>
                          <SelectValue placeholder="Select size" />
                        </SelectTrigger>
                        <SelectContent>
                          {CLOTHING_SIZES.map((size) => <SelectItem key={size} value={size}>{size}</SelectItem>)}
                        </SelectContent>
                      </Select>
                    </div>
                  )}
                </div>
              </div>
              <div className="mt-5 space-y-3">
                <div>
                  <h3 className="font-semibold">Choose a pickup location</h3>
                  <p className="text-sm text-muted-foreground">Selecting a store adds one item to your cart. Your whole order will use this pickup location.</p>
                </div>
                {locationsQuery.isPending ? (
                  <LoadingState label="Loading pickup locations…" />
                ) : locationsQuery.error ? (
                  <ErrorState error={locationsQuery.error} />
                ) : (
                  <ul className="space-y-2">
                    {selectedStoreInventory.map(({ store, available: storeQty }) => (
                      <li key={store.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border p-3">
                        <div>
                          <p className="font-medium">{store.name}</p>
                          {store.address && <p className="text-sm text-muted-foreground">{store.address}</p>}
                          <p className={cn("text-sm font-semibold", storeQty > 0 ? "text-emerald-800" : "text-amber-800")}>
                            {storeQty > 0 ? `${storeQty} available for pickup` : "0 available · may be backordered"}
                          </p>
                        </div>
                        <Button
                          type="button"
                          variant="lime"
                          size="sm"
                          disabled={requiresSize(selectedProduct) && !selectedSizes[selectedProduct.id]}
                          onClick={() => addToCart(selectedProduct, store.id)}
                        >
                          <ShoppingBag /> Select for pickup here
                        </Button>
                      </li>
                    ))}
                  </ul>
                )}
                {cart.length > 0 && pickupLocationId && (
                  <p className="text-sm text-muted-foreground">
                    Current cart pickup location: {stores.find((store) => store.id === pickupLocationId)?.name ?? "not set"}. Selecting a different store changes the location for the entire cart.
                  </p>
                )}
              </div>
              <DialogFooter>
                <Button variant="outline" onClick={() => setSelectedProduct(null)}>
                  Keep browsing
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}

