import { ArrowUpRight } from "lucide-react";
import Link from "next/link";
import { SmartImage } from "@/components/ui";
import { cn } from "@/lib/cn";
import type { Category } from "@/types";

export function CategoryCard({ category, variant = "tile", productCount }: { category: Category; variant?: "tile" | "circle" | "feature"; productCount?: number }) {
  if (variant === "circle") {
    return (
      <Link prefetch={false} href={`/category/${category.slug}`} className="aa-press group flex flex-col items-center gap-2 text-center">
        <span className="relative h-[68px] w-[68px] overflow-hidden rounded-full border border-line bg-[#F4F2F0] transition-colors group-hover:border-primary/50 sm:h-20 sm:w-20">
          {/* alt="" is intentional: the link's visible text names the category, so a descriptive alt would be announced redundantly. */}
          <SmartImage src={category.image.src} alt="" fill sizes="80px" className="object-cover transition-transform duration-[var(--motion-slow)] ease-out group-hover:scale-[1.03]" />
        </span>
        <span className="text-xs text-ink group-hover:text-primary">{category.name}</span>
      </Link>
    );
  }
  // Feature tiles (the /categories page) show the same photo as the
  // homepage "Shop by Categories" cards: thumbnail ?? image. The
  // category `image` is a flat vector illustration (public/images/categories),
  // which is why the phone Categories page showed drawings while the
  // homepage showed photos. Circle/tile variants keep the illustration.
  const featureImage = category.thumbnail ?? category.image;
  return (
    <Link prefetch={false} href={`/category/${category.slug}`} className="aa-press group block">
      <div className={cn("relative overflow-hidden rounded-card bg-[#F4F2F0]", variant === "feature" ? "aspect-[4/5]" : "aspect-[8/9]")}>
        {/* alt="" is intentional: the link's visible text names the category (overlay/caption), so a descriptive alt would be announced redundantly. */}
        <SmartImage src={(variant === "feature" ? featureImage : category.image).src} alt="" fill sizes="(min-width:1024px) 16vw, 33vw" className="object-cover transition-transform duration-[var(--motion-slow)] ease-out group-hover:scale-[1.03]" />
        {variant === "feature" && <div className="absolute inset-x-0 bottom-0 h-1/2 bg-gradient-to-t from-ink/65 via-ink/25 to-transparent" />}
        {variant === "feature" && (
          <div className="absolute inset-x-0 bottom-0 p-4 text-white">
            <p className="flex items-center gap-1.5 font-serif text-2xl">
              {category.name}
              <ArrowUpRight className="h-5 w-5 transition-transform duration-300 ease-out group-hover:-translate-y-0.5 group-hover:translate-x-0.5" aria-hidden />
            </p>
            {productCount !== undefined && <p className="text-xs opacity-80">{productCount} {productCount === 1 ? "product" : "products"}</p>}
          </div>
        )}
      </div>
      {variant === "tile" && (
        <p className="mt-2.5 flex items-center justify-center gap-1 text-sm text-ink transition-colors duration-300 group-hover:text-primary">
          {category.name}
          <ArrowUpRight className="h-3.5 w-3.5 opacity-60 transition-[transform,opacity] duration-300 ease-out group-hover:-translate-y-0.5 group-hover:translate-x-0.5 group-hover:opacity-100" aria-hidden />
        </p>
      )}
    </Link>
  );
}
