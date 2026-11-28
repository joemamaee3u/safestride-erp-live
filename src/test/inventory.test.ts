import { describe, expect, it } from "vitest";
import {
  availableQuantity,
  buildInventory,
  filterProducts,
  formatUSD,
  stockStatus,
  type AvailabilityRow,
} from "@/lib/inventory";

const row = (over: Partial<AvailabilityRow>): AvailabilityRow => ({
  product_id: "p1",
  sku: "IER-303",
  product_name: "Basecamp 20F Sleeping Bag",
  category: "Sleeping Gear",
  barcode: "8100000000303",
  price: 189,
  reorder_point: 15,
  location_id: "provo-trail-lab",
  location_name: "Provo Trail Lab",
  location_type: "Retail",
  quantity_on_hand: 40,
  quantity_reserved: 0,
  ...over,
});

describe("inventory rules", () => {
  it("available is on hand minus reserved", () => {
    expect(availableQuantity(40, 5)).toBe(35);
  });

  it("flags low stock at or below the reorder point", () => {
    expect(stockStatus(15, 15)).toBe("low");
    expect(stockStatus(16, 15)).toBe("ok");
  });

  it("flags out of stock when nothing is available", () => {
    expect(stockStatus(0, 15)).toBe("out");
    expect(stockStatus(-3, 15)).toBe("out");
  });

  it("uses reserved quantities when computing a location's status", () => {
    const { products } = buildInventory([row({ quantity_on_hand: 20, quantity_reserved: 6 })]);
    expect(products[0]!.stock["provo-trail-lab"]).toMatchObject({ available: 14, status: "low" });
  });

  it("low-stock filter keeps only products low at a shown location", () => {
    const { products } = buildInventory([
      row({}),
      row({ location_id: "salt-lake-showroom", location_name: "Salt Lake Showroom", quantity_on_hand: 10 }),
    ]);
    const base = { q: "", category: "all", lowOnly: true };
    expect(filterProducts(products, { ...base, locationIds: ["provo-trail-lab"] })).toHaveLength(0);
    expect(filterProducts(products, { ...base, locationIds: ["provo-trail-lab", "salt-lake-showroom"] })).toHaveLength(1);
  });

  it("formats money in US dollars", () => {
    expect(formatUSD(1299)).toBe("$1,299.00");
  });
});
