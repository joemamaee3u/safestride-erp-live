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
import type { ErpProduct } from "@/lib/erp-api";
import { cn } from "@/lib/utils";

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

export function ProductPhoto({ product, className }: { product: ErpProduct; className?: string }) {
  const photo = PRODUCT_PHOTOS[product.sku];
  if (photo) {
    return (
      <img src={photo} alt={product.name} className={cn("h-full w-full object-cover", className)} />
    );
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

