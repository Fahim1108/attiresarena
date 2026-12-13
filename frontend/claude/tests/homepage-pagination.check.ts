import { describe, expect, it } from "vitest";
import { mockProducts } from "@/mocks/products";
import { homepageSections } from "@/config/homepage";
import { pageItems, paginationPages, totalPagesFor } from "@/lib/homepage-pagination";
import {
  eligibleCandidates,
  selectHomepageCollections,
  selectMixedProducts,
  type MerchandisingCandidate,
} from "@/lib/merchandising";
import { curatedInventoryCollection } from "@/services/adapters/owner-catalogue";
import type { Product } from "@/types";

/**
 * Homepage pagination (Fahim, 2026-12-13): many shirts uploaded, only
 * 8 showed on the homepage — the rails were hard-capped at 8 in three
 * places (collection fetch, merchandising pick, HomepageView slice)
 * with a "View All" link to a collection page that was capped at 8
 * too. Now each rail gets its whole pool and pages 1, 2, 3 below the
 * grid; the section limit is the page size, so page 1 is unchanged.
 */

const now = Date.parse("2026-10-25T00:00:00Z");
const candidates: MerchandisingCandidate[] = mockProducts.map((product) => ({
  product,
  status: "published",
  publishedAt: product.createdAt,
}));

function product(overrides: Partial<Product> & { id: string; slug: string }): Product {
  return {
    name: overrides.slug,
    shortDescription: "",
    description: "",
    categoryId: "cat-shirts",
    brandId: "",
    price: 45000,
    colors: [{ id: "standard", name: "Standard", hex: "#6B0202" }],
    sizes: ["M"],
    variants: [{ id: `${overrides.id}-v`, sku: overrides.id, colorId: "standard", size: "M", stock: 1 }],
    imagesByColor: {},
    defaultImages: [{ src: "/x.jpg", alt: overrides.slug }],
    details: [],
    badges: [],
    isNewArrival: false,
    isFeatured: false,
    isBestSeller: false,
    rating: { average: 0, count: 0 },
    createdAt: "2026-11-18T10:00:00.000Z",
    tags: [],
    ...overrides,
  };
}

describe("homepage pagination helpers", () => {
  it("counts pages and slices them in order, clamping out-of-range pages", () => {
    const items = Array.from({ length: 20 }, (_, i) => i + 1);
    expect(totalPagesFor(20, 8)).toBe(3);
    expect(totalPagesFor(16, 8)).toBe(2);
    expect(totalPagesFor(0, 8)).toBe(1);
    expect(totalPagesFor(5, 8)).toBe(1);
    expect(pageItems(items, 1, 8)).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
    expect(pageItems(items, 2, 8)).toEqual([9, 10, 11, 12, 13, 14, 15, 16]);
    expect(pageItems(items, 3, 8)).toEqual([17, 18, 19, 20]);
    expect(pageItems(items, 99, 8)).toEqual([17, 18, 19, 20]);
    expect(pageItems(items, 0, 8)).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
  });

  it("lists every page when there are seven or fewer, otherwise windows with ellipsis", () => {
    expect(paginationPages(1, 3)).toEqual([1, 2, 3]);
    expect(paginationPages(4, 7)).toEqual([1, 2, 3, 4, 5, 6, 7]);
    expect(paginationPages(1, 10)).toEqual([1, 2, "…", 10]);
    expect(paginationPages(5, 10)).toEqual([1, "…", 4, 5, 6, "…", 10]);
    expect(paginationPages(10, 10)).toEqual([1, "…", 9, 10]);
  });
});

describe("homepage rails get the whole pool when paginated", () => {
  it("selectMixedProducts still defaults to 8, but returns every eligible product when asked", () => {
    const capped = selectMixedProducts(candidates, { kind: "new-arrivals", now });
    expect(capped).toHaveLength(8);
    const all = selectMixedProducts(candidates, { kind: "new-arrivals", now, limit: 500 });
    expect(all).toHaveLength(eligibleCandidates(candidates, now).length);
    expect(all.length).toBeGreaterThan(8);
    // Page 1 is unchanged: the first 8 are the same products, same order.
    expect(all.slice(0, 8).map((p) => p.id)).toEqual(capped.map((p) => p.id));
  });

  it("selectHomepageCollections stays capped by default and uncaps for the homepage", () => {
    const capped = selectHomepageCollections(homepageSections, candidates);
    expect(capped.get("new-arrivals")).toHaveLength(8);
    const uncapped = selectHomepageCollections(homepageSections, candidates, { uncapped: true });
    expect(uncapped.get("new-arrivals")!.length).toBeGreaterThan(8);
    expect(uncapped.get("new-arrivals")!.slice(0, 8).map((p) => p.id)).toEqual(
      capped.get("new-arrivals")!.map((p) => p.id),
    );
  });

  it("curatedInventoryCollection still defaults to 8, but honours a bigger caller limit", () => {
    const twelve = Array.from({ length: 12 }, (_, i) =>
      product({ id: `real-${i + 1}`, slug: `shirt-${i + 1}`, createdAt: `2026-11-${String(10 + i).padStart(2, "0")}T10:00:00.000Z` }),
    );
    expect(curatedInventoryCollection(twelve, "new-arrivals")).toHaveLength(8);
    const all = curatedInventoryCollection(twelve, "new-arrivals", 500);
    expect(all).toHaveLength(12);
    // Newest first, same order as the capped first page.
    expect(all.slice(0, 8).map((p) => p.id)).toEqual(
      curatedInventoryCollection(twelve, "new-arrivals").map((p) => p.id),
    );
    expect(all[0]?.id).toBe("real-12");
  });
});
