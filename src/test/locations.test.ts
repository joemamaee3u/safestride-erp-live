import { describe, expect, it } from "vitest";
import { LOCATIONS, RETAIL_LOCATIONS } from "@/lib/locations";

describe("company locations", () => {
  it("has exactly the three IER locations", () => {
    expect(LOCATIONS.map((l) => l.name)).toEqual([
      "Provo Trail Lab",
      "Salt Lake Showroom",
      "Utah Fulfillment Hub",
    ]);
  });

  it("offers store pickup only at the two retail stores", () => {
    expect(RETAIL_LOCATIONS.map((l) => l.id)).toEqual(["provo-trail-lab", "salt-lake-showroom"]);
  });
});
