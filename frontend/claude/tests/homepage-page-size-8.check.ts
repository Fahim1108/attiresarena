import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { effectiveRailPageSize, pageItems, totalPagesFor } from "@/lib/homepage-pagination";

/**
 * Homepage page size is 8 on every device (Fahim, 2026-12-14,
 * superseding the same-day mobile-4 rule): a phone shows all 8
 * products of a page, the rest sit on pages 2+. The grid CSS no
 * longer hides items 5+ below 768px, and the mobile hook is gone —
 * the rail no longer has a viewport-dependent page size at all.
 */

function readSource(relativePath: string): string {
  return readFileSync(new URL(`../${relativePath}`, import.meta.url), "utf8");
}

describe("effectiveRailPageSize", () => {
  it("is the admin limit on every device, defaulting to 8", () => {
    expect(effectiveRailPageSize(8)).toBe(8);
    expect(effectiveRailPageSize(12)).toBe(12);
    expect(effectiveRailPageSize(4)).toBe(4);
    expect(effectiveRailPageSize(2)).toBe(2);
    expect(effectiveRailPageSize(1)).toBe(1);
    expect(effectiveRailPageSize(0)).toBe(8);
    expect(effectiveRailPageSize(Number.NaN)).toBe(8);
  });
});

describe("every product is reachable page-wise at 8 per page", () => {
  const items = Array.from({ length: 16 }, (_, i) => i + 1);

  it("16 products are 2 pages of 8, in order, no gaps or duplicates", () => {
    const size = effectiveRailPageSize(8);
    expect(totalPagesFor(items.length, size)).toBe(2);
    const seen = [1, 2].flatMap((p) => pageItems(items, p, size));
    expect(seen).toEqual(items);
  });

  it("the first page is the same first 8 products on phone and desktop", () => {
    expect(pageItems(items, 1, effectiveRailPageSize(8))).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
  });

  it("page 2 holds products 9-16", () => {
    expect(pageItems(items, 2, effectiveRailPageSize(8))).toEqual([9, 10, 11, 12, 13, 14, 15, 16]);
  });

  it("a 9-product section is 2 pages: 8 + 1, nothing hidden", () => {
    const nine = Array.from({ length: 9 }, (_, i) => i + 1);
    const size = effectiveRailPageSize(8);
    expect(totalPagesFor(nine.length, size)).toBe(2);
    expect(pageItems(nine, 2, size)).toEqual([9]);
  });
});

describe("resizing never leaves a blank page or a lost product", () => {
  const items = Array.from({ length: 16 }, (_, i) => i + 1);
  // The rail clamps the page on every render: current = min(page, totalPages).
  const clamp = (page: number, totalPages: number) => Math.min(page, totalPages);

  it("page count is the same at every viewport, so a resize changes nothing", () => {
    const size = effectiveRailPageSize(8);
    expect(totalPagesFor(items.length, size)).toBe(2);
    expect(clamp(2, totalPagesFor(items.length, size))).toBe(2);
    expect(pageItems(items, 2, size)).toEqual([9, 10, 11, 12, 13, 14, 15, 16]);
  });
});

describe("rail wiring (source guards)", () => {
  it("the rail uses the effective page size for its pager, with no mobile hook", () => {
    const rail = readSource("src/components/home/HomepageProductRail.tsx");
    expect(rail).not.toContain("useIsMobile");
    expect(rail).toContain("effectiveRailPageSize(pageSize)");
    expect(rail).toContain("totalPagesFor(products.length, size)");
    expect(rail).toContain("pageItems(products, current, size)");
  });

  it("the CSS no longer hides grid items 5+ on a phone", () => {
    const css = readSource("src/components/home/MerchandisingSection.module.css");
    expect(css).not.toContain("nth-child(n+5)");
  });

  it("the mobile hook file is gone", () => {
    expect(() => readSource("src/design-system/use-is-mobile.ts")).toThrow();
  });
});
