import type { Brand, Product } from "@/types";
import { cn } from "@/lib/cn";
import { ProductCard } from "./ProductCard";

/**
 * `priorityCount` cards load eagerly (preload). Listing pages keep
 * the default 4 — their first row is above the fold. The homepage
 * passes 0: the banner is the LCP element there and the grids sit
 * below it, so preloading card photos only competes with the banner
 * (PageSpeed 2026-12-04).
 */
export function ProductGrid({ products, brands = [], columns = 4, className, priorityCount = 4 }: { products: Product[]; brands?: Brand[]; columns?: 3 | 4 | 6; className?: string; priorityCount?: number }) {
  const brandNames = new Map(brands.map((b) => [b.id, b.name]));
  return (
    <ul className={cn("grid grid-cols-2 gap-x-3 gap-y-8 sm:gap-x-5 md:grid-cols-3", columns === 4 && "lg:grid-cols-4", columns === 6 && "lg:grid-cols-6 lg:gap-x-4", className)}>
      {products.map((p, i) => (
        <li key={p.id}>
          <ProductCard product={p} brandName={brandNames.get(p.brandId)} priority={i < priorityCount} />
        </li>
      ))}
    </ul>
  );
}
