import { describe, expect, it } from "vitest";
import type { ErpProduct } from "@/lib/erp-api";
import { buildTripPlan, detectTripConditions } from "@/lib/trip-planner";

const PRODUCT_SKUS = [
  "IER-301",
  "IER-303",
  "IER-304",
  "IER-305",
  "IER-306",
  "IER-309",
  "IER-310",
  "IER-311",
  "IER-312",
  "IER-313",
  "IER-314",
  "IER-315",
  "IER-316",
  "IER-317",
  "IER-318",
  "IER-319",
  "SSF-101",
  "SSF-102",
  "SSF-103",
  "SSF-104",
] as const;

function catalogWithout(...missing: string[]): ErpProduct[] {
  return PRODUCT_SKUS.filter((sku) => !missing.includes(sku)).flatMap((sku, index) => [
    {
      id: `product-${sku}`,
      product_id: `product-${sku}`,
      sku,
      name: `Product ${sku}`,
      category: "Camping",
      barcode: `000${index}`,
      price: index + 10,
      location_id: "provo",
      location_name: "Provo Trail Lab",
      quantity_available: 4,
    },
    {
      id: `product-${sku}`,
      product_id: `product-${sku}`,
      sku,
      name: `Product ${sku}`,
      category: "Camping",
      barcode: `000${index}`,
      price: index + 10,
      location_id: "salt-lake",
      location_name: "Salt Lake Showroom",
      quantity_available: 6,
    },
  ]);
}

function bySku(plan: ReturnType<typeof buildTripPlan>, sku: string) {
  return plan.recommendations.find((recommendation) => recommendation.product.sku === sku);
}

describe("trip planner", () => {
  it("detects destination conditions without regard to case", () => {
    expect(detectTripConditions("OLYMPIC FOREST base camp")).toMatchObject({
      wet: true,
      basecamp: true,
    });
    expect(detectTripConditions("Rocky Mountain winter trail")).toMatchObject({
      cold: true,
      rugged: true,
    });
    expect(detectTripConditions("Moab DESERT canyon")).toMatchObject({ hot: true, rugged: true });
    expect(detectTripConditions("Arctic")).toMatchObject({ cold: true });
    expect(detectTripConditions("Beach")).toMatchObject({ hot: true, wet: true });
    expect(detectTripConditions("Forest")).toMatchObject({ wet: true });
  });

  it("keeps a one-day trip focused on essentials", () => {
    const plan = buildTripPlan(catalogWithout(), { people: 2, days: 1, destination: "City park" });

    expect(bySku(plan, "IER-301")?.quantity).toBe(2);
    expect(bySku(plan, "IER-306")?.quantity).toBe(2);
    expect(bySku(plan, "SSF-102")?.quantity).toBe(2);
    expect(bySku(plan, "IER-309")).toBeUndefined();
    expect(bySku(plan, "SSF-101")).toBeUndefined();
    expect(bySku(plan, "IER-313")).toBeUndefined();
  });

  it("calculates group quantities for a multi-day mountain basecamp trip", () => {
    const plan = buildTripPlan(catalogWithout(), {
      people: 5,
      days: 3,
      destination: "Rocky Mountain basecamp",
    });

    expect(bySku(plan, "IER-310")?.quantity).toBe(5);
    expect(bySku(plan, "IER-311")?.quantity).toBe(5);
    expect(bySku(plan, "IER-312")?.quantity).toBe(5);
    expect(bySku(plan, "SSF-102")?.quantity).toBe(5);
    expect(bySku(plan, "IER-313")?.quantity).toBe(2);
    expect(bySku(plan, "IER-314")?.quantity).toBe(2);
    expect(bySku(plan, "IER-315")?.quantity).toBe(2);
    expect(bySku(plan, "SSF-104")?.quantity).toBe(3);
    expect(bySku(plan, "IER-318")?.quantity).toBe(5);
    expect(bySku(plan, "SSF-103")?.quantity).toBe(5);
  });

  it("uses fallback products and adjusts shelter capacity", () => {
    const plan = buildTripPlan(
      catalogWithout("IER-309", "IER-310", "IER-311", "IER-312", "IER-313"),
      {
        people: 5,
        days: 2,
        destination: "Campground",
      },
    );

    expect(bySku(plan, "IER-301")?.quantity).toBe(5);
    expect(bySku(plan, "IER-303")?.quantity).toBe(5);
    expect(bySku(plan, "IER-304")?.quantity).toBe(5);
    expect(bySku(plan, "IER-305")?.quantity).toBe(2);
    expect(bySku(plan, "SSF-101")?.quantity).toBe(3);
  });

  it("aggregates live availability across locations and reports shortages", () => {
    const plan = buildTripPlan(catalogWithout(), { people: 12, days: 1, destination: "City park" });
    const bottle = bySku(plan, "IER-306");

    expect(bottle?.available).toBe(10);
    expect(bottle?.locations).toEqual([
      { locationId: "provo", locationName: "Provo Trail Lab", quantity: 4 },
      { locationId: "salt-lake", locationName: "Salt Lake Showroom", quantity: 6 },
    ]);
    expect(bottle?.shortage).toBe(2);
    expect(bottle?.estimatedPrice).toBe(12 * Number(bottle?.product.price));
  });

  it("rejects invalid trip details", () => {
    expect(() =>
      buildTripPlan(catalogWithout(), { people: 0, days: 2, destination: "Moab" }),
    ).toThrow(/Travelers/);
    expect(() =>
      buildTripPlan(catalogWithout(), { people: 2, days: 0, destination: "Moab" }),
    ).toThrow(/Trip length/);
    expect(() =>
      buildTripPlan(catalogWithout(), { people: 2, days: 2, destination: "  " }),
    ).toThrow(/Destination/);
  });
});


