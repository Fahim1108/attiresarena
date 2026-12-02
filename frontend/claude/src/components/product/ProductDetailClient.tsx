"use client";

import { displayColorId, imagesForColor } from "@/lib/product";
import type { Product, SizeGuide } from "@/types";
import { useProductSize } from "./ProductSizeContext";
import { ProductGallery } from "./ProductGallery";
import { ProductPurchasePanel } from "./ProductPurchasePanel";

/** Fixed-colour display: colour switching is intentionally unavailable, so
 *  the gallery and purchase panel use the requested colour or, by default,
 *  the first colour with selectable stock. Size selection is unlocked for
 *  verified products and stays locked for reviewOnly products — see
 *  ProductPurchasePanel. The size guide opens from its button in the
 *  purchase panel; there is no standalone guide section. */
export function ProductDetailClient({ product, brandName, initialColorId, sizeGuide }: { product: Product; brandName?: string; initialColorId?: string; sizeGuide?: SizeGuide | null }) {
  const selection = useProductSize();
  const colorId = displayColorId(product, initialColorId);
  return (
    <div className="grid gap-8 lg:grid-cols-[1.15fr_1fr] lg:gap-14">
      <ProductGallery images={imagesForColor(product, colorId)} productName={product.name} videoId={product.youtubeVideoId} />
      <div className="lg:sticky lg:top-28 lg:self-start">
        {product.reviewOnly && <p className="mb-4 text-xs text-ink-muted">{product.displaySizeEstimate?"Size shown is provisional until the garment is measured.":"Recorded size — physical verification is still pending."}</p>}
        <ProductPurchasePanel product={product} brandName={brandName} colorId={colorId} onColorChange={() => {}} onSizeChange={selection?.setSize} sizeGuide={sizeGuide} />
      </div>
    </div>
  );
}
