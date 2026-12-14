"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import { useRef, useState } from "react";
import { ProductGrid } from "@/components/product/ProductGrid";
import { cn } from "@/lib/cn";
import { effectiveRailPageSize, pageItems, paginationPages, totalPagesFor } from "@/lib/homepage-pagination";
import type { Brand, Product } from "@/types";
import styles from "./MerchandisingSection.module.css";

/**
 * One homepage product rail with its own pages (Fahim, 2026-12-13):
 * the grid shows `pageSize` products and numbered pages 1, 2, 3 sit
 * below it — no separate "View All" link. Page 1 is exactly the rail
 * the homepage showed before (same products, same order); pages 2+
 * reveal the rest of the section. Each rail keeps its own page, so
 * turning a page in New Arrivals never moves Featured.
 *
 * Page size is 8 on every device (Fahim, 2026-12-14, superseding the
 * same-day mobile-4 rule): the grid CSS no longer hides items 5+
 * below 768px, so a phone shows all 8 products of a page and the
 * rest sit on pages 2+. The pager is computed from the effective
 * page size, so 16 products are 2 pages of 8 on a phone and on
 * desktop alike. Resizing changes nothing — the page count is the
 * same at every viewport, so the rail never sits on a page that no
 * longer exists — no blank page, no lost products.
 *
 * Server-rendered by the homepage with the section's full product list;
 * only the current page's grid is rendered, the rest stays in props.
 * When a rail has one page or less, no pagination renders at all.
 */
export function HomepageProductRail({
  products,
  brands,
  pageSize,
  sectionId,
}: {
  products: Product[];
  brands: Brand[];
  pageSize: number;
  sectionId: string;
}) {
  // Effective page size is the section limit on every device (8 by
  // default). The pager is computed from this size, never from the
  // raw limit, so page numbers always match the grid.
  const size = effectiveRailPageSize(pageSize);
  const totalPages = totalPagesFor(products.length, size);
  const [page, setPage] = useState(1);
  // Clamped on every render: if the pool shrinks (e.g. admin edits the
  // section) or the viewport crosses the mobile breakpoint and the
  // page count drops, the rail never sits on a page that no longer
  // exists — it lands on the last valid page instead, never blank.
  const current = Math.min(page, totalPages);
  const railRef = useRef<HTMLDivElement>(null);

  const goTo = (next: number) => {
    const target = Math.min(Math.max(1, next), totalPages);
    setPage(target);
    railRef.current?.scrollIntoView({
      behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth",
      block: "start",
    });
  };

  const btn =
    "flex h-11 min-w-11 items-center justify-center rounded-control border px-3 text-sm transition-colors";

  return (
    <div ref={railRef} data-homepage-rail={sectionId} className="scroll-mt-20">
      <ProductGrid products={pageItems(products, current, size)} brands={brands} columns={4} className={styles.grid} priorityCount={0} />
      {totalPages > 1 && (
        <nav aria-label="Pagination" className="mt-8 flex flex-wrap items-center justify-center gap-1.5">
          {current <= 1 ? (
            <span className={cn(btn, "cursor-not-allowed border-[#8f8985] opacity-70")} aria-disabled="true">
              <ChevronLeft className="h-4 w-4" aria-hidden />
            </span>
          ) : (
            <button type="button" onClick={() => goTo(current - 1)} className={cn(btn, "border-[#8f8985]")} aria-label="Previous page">
              <ChevronLeft className="h-4 w-4" aria-hidden />
            </button>
          )}
          {paginationPages(current, totalPages).map((p, i) =>
            p === "…" ? (
              <span key={`e${i}`} className="px-1 text-ink-muted">…</span>
            ) : p === current ? (
              <span key={p} aria-current="page" className={cn(btn, "border-primary bg-primary text-white")}>
                {p}
              </span>
            ) : (
              <button key={p} type="button" onClick={() => goTo(p)} className={cn(btn, "border-[#8f8985] text-ink hover:border-primary")} aria-label={`Page ${p}`}>
                {p}
              </button>
            ),
          )}
          {current >= totalPages ? (
            <span className={cn(btn, "cursor-not-allowed border-[#8f8985] opacity-70")} aria-disabled="true">
              <ChevronRight className="h-4 w-4" aria-hidden />
            </span>
          ) : (
            <button type="button" onClick={() => goTo(current + 1)} className={cn(btn, "border-[#8f8985]")} aria-label="Next page">
              <ChevronRight className="h-4 w-4" aria-hidden />
            </button>
          )}
        </nav>
      )}
    </div>
  );
}
