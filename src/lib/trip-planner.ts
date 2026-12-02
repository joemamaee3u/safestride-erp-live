import type { ErpProduct } from "@/lib/erp-api";

export interface TripProfile {
  people: number;
  days: number;
  destination: string;
}

export interface TripConditions {
  hot: boolean;
  cold: boolean;
  wet: boolean;
  rugged: boolean;
  basecamp: boolean;
}

export type TripRecommendationGroup = "Essentials" | "Camp setup" | "Destination extras";

export interface TripLocationAvailability {
  locationId: string;
  locationName: string;
  quantity: number;
}

export interface TripRecommendation {
  product: ErpProduct;
  quantity: number;
  reasons: string[];
  group: TripRecommendationGroup;
  available: number;
  shortage: number;
  locations: TripLocationAvailability[];
  estimatedPrice: number;
}

export interface TripPlan {
  profile: TripProfile;
  conditions: TripConditions;
  recommendations: TripRecommendation[];
  totalUnits: number;
  estimatedTotal: number;
}

interface CatalogProduct {
  product: ErpProduct;
  available: number;
  locations: TripLocationAvailability[];
}

const DESTINATION_PATTERNS = {
  hot: /\b(desert|beach|tropical|moab|zion|canyon|arizona|nevada|hot|mesa|red rock)\b/i,
  cold: /\b(arctic|polar|tundra|mountain|alpine|winter|snow|cold|uinta|rocky|glacier|high elevation)\b/i,
  wet: /\b(beach|coast|rain|rainy|forest|olympic|pacific|wet|lake|waterfall)\b/i,
  rugged: /\b(mountain|trail|backpack|backpacking|hike|hiking|alpine|canyon|rocky|wilderness)\b/i,
  basecamp: /\b(basecamp|base camp|campground|car camp|car camping|cabin|festival|lake)\b/i,
} as const;

export function detectTripConditions(destination: string): TripConditions {
  const normalized = destination.trim();
  return {
    hot: DESTINATION_PATTERNS.hot.test(normalized),
    cold: DESTINATION_PATTERNS.cold.test(normalized),
    wet: DESTINATION_PATTERNS.wet.test(normalized),
    rugged: DESTINATION_PATTERNS.rugged.test(normalized),
    basecamp: DESTINATION_PATTERNS.basecamp.test(normalized),
  };
}

function validateProfile(profile: TripProfile) {
  if (!Number.isSafeInteger(profile.people) || profile.people < 1 || profile.people > 50) {
    throw new RangeError("Travelers must be a whole number between 1 and 50.");
  }
  if (!Number.isSafeInteger(profile.days) || profile.days < 1 || profile.days > 30) {
    throw new RangeError("Trip length must be a whole number between 1 and 30 days.");
  }
  if (!profile.destination.trim()) {
    throw new Error("Destination is required.");
  }
}

function aggregateCatalog(rows: ErpProduct[]) {
  const byProduct = new Map<
    string,
    { product: ErpProduct; locations: Map<string, TripLocationAvailability> }
  >();

  for (const row of rows) {
    const productId = String(row.product_id ?? row.id ?? "");
    if (!productId) continue;

    const entry = byProduct.get(productId) ?? {
      product: {
        ...row,
        id: productId,
        product_id: productId,
        name: row.name ?? row.product_name ?? "Unnamed product",
      },
      locations: new Map<string, TripLocationAvailability>(),
    };

    const locationId = String(row.location_id ?? row.location_name ?? "unassigned");
    const current = entry.locations.get(locationId);
    const quantity = Math.max(0, Number(row.quantity_available ?? row.quantity_on_hand ?? 0) || 0);
    entry.locations.set(locationId, {
      locationId,
      locationName: row.location_name || current?.locationName || "Inventory location",
      quantity: (current?.quantity ?? 0) + quantity,
    });
    byProduct.set(productId, entry);
  }

  const bySku = new Map<string, CatalogProduct>();
  for (const entry of byProduct.values()) {
    const locations = [...entry.locations.values()].sort((a, b) =>
      a.locationName.localeCompare(b.locationName),
    );
    bySku.set(entry.product.sku.toUpperCase(), {
      product: entry.product,
      locations,
      available: locations.reduce((sum, location) => sum + location.quantity, 0),
    });
  }
  return bySku;
}

export function buildTripPlan(catalogRows: ErpProduct[], profile: TripProfile): TripPlan {
  validateProfile(profile);

  const normalizedProfile = { ...profile, destination: profile.destination.trim() };
  const conditions = detectTripConditions(normalizedProfile.destination);
  const catalog = aggregateCatalog(catalogRows);
  const recommendations = new Map<string, TripRecommendation>();
  const partyGroups = Math.ceil(normalizedProfile.people / 4);
  const overnight = normalizedProfile.days > 1;

  const pick = (...skus: string[]) => {
    for (const sku of skus) {
      const found = catalog.get(sku.toUpperCase());
      if (found) return found;
    }
    return undefined;
  };

  const add = (
    choices: string[],
    quantity: number,
    reason: string,
    group: TripRecommendationGroup,
  ) => {
    const selected = pick(...choices);
    if (!selected || quantity < 1) return;

    const key = selected.product.id;
    const existing = recommendations.get(key);
    if (existing) {
      existing.quantity = Math.max(existing.quantity, quantity);
      if (!existing.reasons.includes(reason)) existing.reasons.push(reason);
      existing.shortage = Math.max(0, existing.quantity - existing.available);
      existing.estimatedPrice = existing.quantity * Number(existing.product.price ?? 0);
      return;
    }

    recommendations.set(key, {
      product: selected.product,
      quantity,
      reasons: [reason],
      group,
      available: selected.available,
      shortage: Math.max(0, quantity - selected.available),
      locations: selected.locations,
      estimatedPrice: quantity * Number(selected.product.price ?? 0),
    });
  };

  add(
    overnight ? ["IER-310", "IER-301"] : ["IER-301", "IER-310"],
    normalizedProfile.people,
    overnight
      ? "One overnight pack per traveler keeps shared and personal gear organized."
      : "One daypack per traveler carries water, layers, and trail essentials.",
    "Essentials",
  );
  add(
    ["IER-306"],
    normalizedProfile.people,
    "One reusable bottle per traveler supports safe hydration.",
    "Essentials",
  );
  add(
    ["SSF-102"],
    normalizedProfile.people,
    "One headlamp per traveler provides hands-free light and an emergency backup.",
    "Essentials",
  );

  if (overnight) {
    const shelter = pick("IER-309", "SSF-101");
    if (shelter) {
      const capacity = shelter.product.sku.toUpperCase() === "IER-309" ? 3 : 2;
      add(
        [shelter.product.sku],
        Math.ceil(normalizedProfile.people / capacity),
        `Shelter space for ${normalizedProfile.people} travelers, based on ${capacity}-person capacity.`,
        "Camp setup",
      );
    }
    add(
      ["IER-311", "IER-303"],
      normalizedProfile.people,
      "One sleeping bag per traveler for overnight warmth.",
      "Camp setup",
    );
    add(
      ["IER-312", "IER-304"],
      normalizedProfile.people,
      "One insulated sleeping pad per traveler for comfort and ground protection.",
      "Camp setup",
    );
    add(
      ["IER-313", "IER-305"],
      partyGroups,
      "One compact stove for every four travelers supports group meal preparation.",
      "Camp setup",
    );
    add(
      ["IER-314"],
      partyGroups,
      "One cookware set for every four travelers matches the stove plan.",
      "Camp setup",
    );
    add(
      ["IER-316"],
      normalizedProfile.people,
      "One insulated mug per traveler for camp drinks and meals.",
      "Camp setup",
    );
    add(
      ["IER-317"],
      partyGroups,
      "One lantern for every four travelers provides shared campsite lighting.",
      "Camp setup",
    );
  }

  if (normalizedProfile.days >= 3 || conditions.hot) {
    add(
      ["IER-315"],
      partyGroups,
      "A water filter for every four travelers adds reliable water capacity on longer or hot trips.",
      "Destination extras",
    );
  }

  if (conditions.wet) {
    add(
      ["IER-319"],
      partyGroups,
      "Wet conditions call for shared overhead rain protection.",
      "Destination extras",
    );
    add(
      ["SSF-103"],
      normalizedProfile.people,
      "One waterproof shell per traveler helps manage rain and wind.",
      "Destination extras",
    );
  }

  if (conditions.cold) {
    add(
      ["SSF-103"],
      normalizedProfile.people,
      "One protective shell per traveler adds a weather-resistant outer layer in cold conditions.",
      "Destination extras",
    );
    if (overnight) {
      add(
        ["IER-311", "IER-303"],
        normalizedProfile.people,
        "The colder destination makes an insulated sleeping bag essential.",
        "Camp setup",
      );
    }
  }

  if (conditions.rugged) {
    add(
      ["SSF-104", "IER-308"],
      Math.ceil(normalizedProfile.people / 2),
      "A trekking-pole set for every two travelers adds stability on rugged terrain.",
      "Destination extras",
    );
  }

  if (conditions.basecamp) {
    add(
      ["IER-318"],
      normalizedProfile.people,
      "One camp chair per traveler makes a basecamp stay more comfortable.",
      "Destination extras",
    );
  }

  const result = [...recommendations.values()];
  return {
    profile: normalizedProfile,
    conditions,
    recommendations: result,
    totalUnits: result.reduce((sum, recommendation) => sum + recommendation.quantity, 0),
    estimatedTotal: result.reduce((sum, recommendation) => sum + recommendation.estimatedPrice, 0),
  };
}


