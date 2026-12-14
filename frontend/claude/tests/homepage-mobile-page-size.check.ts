import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { effectiveRailPageSize, pageItems, totalPagesFor } from "@/lib/homepage-pagination";

/**
 * Homepage mobile page size (Fahim, 2026-12-14): 4 per page on a phone
 * is fine, but every product must be reachable page-wise. The grid CSS
 * hides items 5+ below 768px, so 8 per page left products 5-8 and
 * 13-16 unreachable on a phone. The rail now uses 4 per page on mobile
 * and the admin limit on desktop, and the pager is computed from the
 * ACTIVE page size — 16 products are 4 pages of 4 on mobile, 2 pages
 * of 8 on desktop. The CSS rule itself is NOT removed.
 */

function readSource(relativePath: string): string {
  return readFileSync(new URL(`../${relativePath}`, import.meta.url), "utf8");
}

describe("effectiveRailPageSize", () => {
  it("is 4 on mobile for any admin limit of 4 or more", () => {
    expect(effectiveRailPageSize(true, 8)).toBe(4);
    expect(effectiveRailPageSize(true, 12)).toBe(4);
    expect(effectiveRailPageSize(true, 4)).toBe(4);
  });

  it("still respects a smaller admin limit on mobile", () => {
    expect(effectiveRailPageSize(true, 2)).toBe(2);
    expect(effectiveRailPageSize(true, 1)).toBe(1);
  });

  it("is the admin limit on desktop, defaulting to 8", () => {
    expect(effectiveRailPageSize(false, 8)).toBe(8);
    expect(effectiveRailPageSize(false, 12)).toBe(12);
    expect(effectiveRailPageSize(false, 0)).toBe(8);
    expect(effectiveRailPageSize(false, Number.NaN)).toBe(8);
  });
});

describe("every product is reachable page-wise at both page sizes", () => {
  const items = Array.from({ length: 16 }, (_, i) => i + 1);

  it("16 products are 4 pages of 4 on mobile, in order, no gaps or duplicates", () => {
    const size = effectiveRailPageSize(true, 8);
    expect(totalPagesFor(items.length, size)).toBe(4);
    const seen = [1, 2, 3, 4].flatMap((p) => pageItems(items, p, size));
    expect(seen).toEqual(items);
  });

  it("16 products are 2 pages of 8 on desktop, in order", () => {
    const size = effectiveRailPageSize(false, 8);
    expect(totalPagesFor(items.length, size)).toBe(2);
    const seen = [1, 2].flatMap((p) => pageItems(items, p, size));
    expect(seen).toEqual(items);
  });

  it("the phone's first page is unchanged: the same first 4 products", () => {
    expect(pageItems(items, 1, effectiveRailPageSize(true, 8))).toEqual([1, 2, 3, 4]);
    expect(pageItems(items, 1, effectiveRailPageSize(false, 8)).slice(0, 4)).toEqual([1, 2, 3, 4]);
  });
});

describe("resizing never leaves a blank page or a lost product", () => {
  const items = Array.from({ length: 16 }, (_, i) => i + 1);
  // The rail clamps the page on every render: current = min(page, totalPages).
  const clamp = (page: number, totalPages: number) => Math.min(page, totalPages);

  it("mobile page 4 to desktop lands on a valid, non-empty page", () => {
    const desktopPages = totalPagesFor(items.length, effectiveRailPageSize(false, 8));
    const current = clamp(4, desktopPages);
    expect(current).toBe(2);
    expect(pageItems(items, current, effectiveRailPageSize(false, 8))).toEqual([9, 10, 11, 12, 13, 14, 15, 16]);
  });

  it("desktop page 2 to mobile lands on a valid, non-empty page", () => {
    const mobilePages = totalPagesFor(items.length, effectiveRailPageSize(true, 8));
    const current = clamp(2, mobilePages);
    expect(current).toBe(2);
    expect(pageItems(items, current, effectiveRailPageSize(true, 8))).toEqual([5, 6, 7, 8]);
  });

  it("every product is still reachable after a resize in either direction", () => {
    for (const isMobile of [true, false]) {
      const size = effectiveRailPageSize(isMobile, 8);
      const pages = totalPagesFor(items.length, size);
      const seen = Array.from({ length: pages }, (_, i) => pageItems(items, i + 1, size)).flat();
      expect(seen).toEqual(items);
    }
  });
});

describe("rail wiring (source guards)", () => {
  it("the rail uses the mobile hook and the effective page size for its pager", () => {
    const rail = readSource("src/components/home/HomepageProductRail.tsx");
    expect(rail).toContain("useIsMobile");
    expect(rail).toContain("effectiveRailPageSize(isMobile, pageSize)");
    expect(rail).toContain("totalPagesFor(products.length, size)");
    expect(rail).toContain("pageItems(products, current, size)");
  });

  it("the CSS hide rule is still there, unchanged — it now hides nothing", () => {
    const css = readSource("src/components/home/MerchandisingSection.module.css");
    expect(css).toContain(".grid > li:nth-child(n+5) { display: none; }");
    expect(css).toContain(".grid > li:nth-child(n+5) { display: list-item; }");
  });

  it("the mobile hook follows the same 768px breakpoint as the CSS", () => {
    const hook = readSource("src/design-system/use-is-mobile.ts");
    expect(hook).toContain('"(max-width: 767px)"');
    expect(hook).toContain("useSyncExternalStore");
  });
});
