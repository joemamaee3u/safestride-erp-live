import { useEffect, useState } from "react";

export type ClothingSize = "Small" | "Medium" | "Large";

export interface StoreCartLine {
  product_id: string;
  quantity: number;
  size?: ClothingSize;
}

const CART_KEY = "ier-store-cart";
const PICKUP_LOCATION_KEY = "ier-store-pickup-location";
const CART_EVENT = "ier-store-cart-change";

function readPickupLocationId() {
  if (typeof window === "undefined") return "";
  return window.localStorage.getItem(PICKUP_LOCATION_KEY) ?? "";
}

function readCart(): StoreCartLine[] {
  if (typeof window === "undefined") return [];
  try {
    const value: unknown = JSON.parse(window.localStorage.getItem(CART_KEY) ?? "[]");
    if (!Array.isArray(value)) return [];
    return value.filter(
      (line): line is StoreCartLine =>
        typeof line?.product_id === "string" &&
        Number.isInteger(line?.quantity) &&
        line.quantity > 0 &&
        (line.size === undefined || line.size === "Small" || line.size === "Medium" || line.size === "Large"),
    );
  } catch {
    return [];
  }
}

export function saveStoreCart(lines: StoreCartLine[]) {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(CART_KEY, JSON.stringify(lines));
  window.dispatchEvent(new Event(CART_EVENT));
}

export function useStoreCart() {
  const [lines, setLinesState] = useState<StoreCartLine[]>([]);
  const [pickupLocationId, setPickupLocationIdState] = useState("");
  const [pickupLocationReady, setPickupLocationReady] = useState(false);

  useEffect(() => {
    const sync = () => {
      setLinesState(readCart());
      setPickupLocationIdState(readPickupLocationId());
      setPickupLocationReady(true);
    };
    sync();
    window.addEventListener(CART_EVENT, sync);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener(CART_EVENT, sync);
      window.removeEventListener("storage", sync);
    };
  }, []);

  const setLines = (next: StoreCartLine[] | ((current: StoreCartLine[]) => StoreCartLine[])) => {
    saveStoreCart(typeof next === "function" ? next(readCart()) : next);
  };
  const setPickupLocationId = (locationId: string) => {
    if (typeof window === "undefined") return;
    if (locationId) window.localStorage.setItem(PICKUP_LOCATION_KEY, locationId);
    else window.localStorage.removeItem(PICKUP_LOCATION_KEY);
    window.dispatchEvent(new Event(CART_EVENT));
  };

  return { lines, setLines, pickupLocationId, setPickupLocationId, pickupLocationReady };
}
