"use client";

import { ShoppingCart } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { Badge, Price, Rating, SmartImage } from "@/components/ui";
import { useStorefront } from "@/context/StorefrontContext";
import { cn } from "@/lib/cn";
import { discountPercent } from "@/lib/format";
import { productCardImageSrc } from "@/lib/media-variant";
import { findVariant, firstAvailableSize, imagesForColor, selectableStock, toCartLine } from "@/lib/product";
import { useCart } from "@/context/CartContext";
import type { Product } from "@/types";
import { useRouter } from "next/navigation";
import { ProductSizeBadge } from "./ProductSizeBadge";
import { WishlistButton } from "./WishlistButton";

export interface ProductCardProps {
  product: Product;
  brandName?: string;
  priority?: boolean;
  sizes?: string;
  className?: string;
}

export function ProductCard({ product, brandName, priority, sizes = "(min-width:1024px) 25vw, (min-width:768px) 33vw, 50vw", className }: ProductCardProps) {
  const { productCard: cfg } = useStorefront();
  const colorId = product.colors[0]?.id;
  const router = useRouter();
  const { addItem, openDrawer } = useCart();

  /** One-size items go straight to the cart; sized items open their product details for variant selection. */
  const addToCart = () => {
    // Prefer the shown colour, then any in-stock colour (one-size items only).
    const colors = [colorId, ...product.colors.map((c) => c.id)].filter((c): c is string => Boolean(c));
    const color = product.sizes.length === 1 ? colors.find((c) => firstAvailableSize(product, c)) : undefined;
    const size = color ? firstAvailableSize(product, color) : undefined;
    const variant = color && size ? findVariant(product, color, size) : undefined;
    if (variant && variant.stock > 0) {
      // A limit refusal already shows the order-limit popup: do not open the drawer over it.
      const { added } = addItem(toCartLine(product, variant, brandName));
      if (added) openDrawer();
    } else {
      router.push(href);
    }
  };
  const images = imagesForColor(product, colorId);
  const main = images[0];
  const hover = images[1];
  /** Rate-limit fix (2026-12-14): the second (hover) photo loads only after a
   * real hover/focus, so phones — which never hover — never download it. Once
   * loaded it stays loaded; the main photo only fades out once the hover photo
   * is ready, so the first hover never flashes an empty frame. */
  const [hoverActive, setHoverActive] = useState(false);
  const [hoverReady, setHoverReady] = useState(false);
  const off = discountPercent(product.price, product.compareAtPrice);
  const soldOut = !product.reviewOnly && selectableStock(product) === 0;
  const href = `/product/${product.slug}${colorId && colorId !== product.colors[0]?.id ? `?color=${colorId}` : ""}`;

  return (
    <article className={cn("aa-product-card group relative", className)} onMouseEnter={() => setHoverActive(true)} onFocus={() => setHoverActive(true)}>
      <div className={cn("relative overflow-hidden rounded-card", cfg.imageAspect === "portrait" ? "aspect-[4/5] sm:aspect-[3/4]" : cfg.imageAspect === "landscape" ? "aspect-[4/3]" : "aspect-square")} style={{ backgroundColor: cfg.imageBackground }}>
        {/* The image link duplicates the product-name link below; hide it from keyboard and assistive tech so each card has a single tab stop. */}
        {/* Phones: the photo fills the frame with object-cover (no letterbox bars) in a 4:5 frame — shorter than the 3:5 frame, which left tall empty bars above/below near-square photos. 4:5 sits between the real photo ratios (near-square ~1.06 and portrait 3:4), so cover crops least on both. From sm up the frame is 3:4 with object-contain, unchanged. */}
        <Link prefetch={false} href={href} tabIndex={-1} aria-hidden className="aa-press absolute inset-0">
          {/* Hover (pointer devices only): gentle 1.05 zoom + cross-fade to the secondary image. */}
          <span className="aa-product-photo absolute inset-0">
            {/* Card slots are small: ask the delivery route for the 640px variant instead of the original upload (product page keeps full size). */}
            {main && <SmartImage src={productCardImageSrc(main.src)} alt={main.alt} fill priority={priority} sizes={sizes} className={cn("aa-product-secondary object-cover sm:object-contain", product.reviewOnly && "bg-white", hover && hoverReady && "[@media(hover:hover)]:group-hover:opacity-0")} />}
            {hover && hoverActive && <SmartImage src={productCardImageSrc(hover.src)} alt="" fill sizes={sizes} onLoad={() => setHoverReady(true)} className="aa-product-secondary object-cover opacity-0 sm:object-contain [@media(hover:hover)]:group-hover:opacity-100" />}
          </span>
        </Link>
        {/* Sold out: light blur over the whole photo with STOCK OUT across the middle (Fahim, 2026-12-03). pointer-events-none keeps the card link clickable; the size badge stays above it. */}
        {soldOut && (
          <span className="pointer-events-none absolute inset-0 z-[5] flex items-center justify-center bg-white/35 backdrop-blur-[2px]">
            <span className="rounded-full bg-primary px-3 py-1 text-xs font-bold uppercase tracking-[0.18em] text-white shadow-sm">Stock out</span>
          </span>
        )}
        {/* Phones: the size sticker is a straight pill in the top-left corner, inset 4px from the left edge and top (Fahim, 2026-12-04: chose straight over diagonal, thicker capsule, then slightly left and up, clear of the collar/shoulder). From sm up it sits in the badge stack as before. */}
        <span className="pointer-events-none absolute left-1 top-1 z-10 sm:hidden">
          <ProductSizeBadge product={product} />
        </span>
        <div className="pointer-events-none absolute left-3 top-2 z-10 hidden flex-col items-start gap-1 sm:left-2.5 sm:top-2.5 sm:flex">
          <ProductSizeBadge product={product} />
          {soldOut ? null : (
            <>
              {cfg.showDiscountBadge && off > 0 && <Badge>{off}% off</Badge>}
              {product.badges.includes("new") && <Badge tone="outline">New</Badge>}
              {product.badges.includes("limited") && <Badge tone="dark">Limited</Badge>}
            </>
          )}
        </div>

      </div>
      <div className="mt-3 space-y-1.5 px-0.5">
        {cfg.showBrand && brandName && <p className="text-[10px] font-medium uppercase tracking-[0.16em] text-ink-muted">{brandName}</p>}
        <div className="flex items-start justify-between gap-2">
          <h3 className="min-w-0 flex-1 line-clamp-1 text-sm text-ink sm:text-[15px]">
            <Link prefetch={false} href={href} title={product.name} className="hover:text-primary">
              {product.name}
            </Link>
          </h3>
          {cfg.showWishlist && <WishlistButton productId={product.id} productName={product.name} variant="inline-sm" className="shrink-0" />}
        </div>
        <Price price={product.price} compareAt={product.compareAtPrice} accent={cfg.showAddToCart} />
        {product.reviewOnly && <p className="text-xs text-ink-muted">In stock · 1 piece</p>}
        {cfg.showRating && product.rating.count > 0 && <Rating value={product.rating.average} count={product.rating.count} />}
        {cfg.showAddToCart && (
          <button
            type="button"
            onClick={addToCart}
            disabled={soldOut}
            aria-label={soldOut ? `${product.name} is sold out` : `Add ${product.name} to cart`}
            className="aa-press group/btn mt-1 flex h-9 w-full items-center justify-center gap-2 rounded-control bg-primary text-xs font-medium text-white transition-colors duration-300 hover:bg-primary-dark disabled:cursor-not-allowed disabled:bg-ink/30 [@media(pointer:coarse)]:h-11"
          >
            <ShoppingCart className="h-3.5 w-3.5" aria-hidden /> {soldOut ? "Sold Out" : "Add to Cart"}
          </button>
        )}
      </div>
    </article>
  );
}
