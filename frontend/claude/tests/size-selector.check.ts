import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { visibleSizes } from "../src/components/product/VariantSelector";
import { displayedSizes, isSizeAvailable } from "../src/lib/product";
import { APPAREL_SIZES } from "../src/lib/catalogue-dimensions";
import type { Product } from "../src/types";

/**
 * Size selector regressions (diagnosed live 2026-12-13, Fahim):
 * the product page for a shirt with only an S variant showed the whole
 * S–10XL template list. Only sizes the product actually has may show
 * — the rest are hidden entirely, not greyed out — and the buttons
 * must be compact on phones.
 */

function stockProduct(stockBySize: Record<string, number>): Product {
  const sizes = Object.keys(stockBySize);
  return {
    id: "dddddddd-dddd-4ddd-8ddd-ddddddddddd1",
    slug: "size-filter-shirt",
    name: "Size Filter Shirt",
    shortDescription: "A shirt for size-filter checks.",
    description: "A shirt for size-filter checks.",
    categoryId: "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee1",
    brandId: "",
    price: 35000,
    colors: [{ id: "standard", name: "Standard", hex: "#6B0202" }],
    sizes,
    variants: sizes.map((size, i) => ({
      id: `dddddddd-dddd-4ddd-8ddd-ddddddddddd${i + 1}`,
      sku: `dddddddd-dddd-4ddd-8ddd-ddddddddddd${i + 1}`,
      colorId: "standard",
      size,
      price: 35000,
      stock: stockBySize[size] ?? 0,
    })),
    imagesByColor: {},
    defaultImages: [{ src: "/x.jpg", alt: "Size Filter Shirt" }],
    details: [],
    badges: [],
    isNewArrival: false,
    isFeatured: false,
    isBestSeller: false,
    rating: { average: 0, count: 0 },
    createdAt: "2026-12-13T00:00:00.000Z",
    tags: [],
    apparelSizing: true,
  };
}

describe("visibleSizes", () => {
  it("shows only the sizes that are available, in template order", () => {
    expect(
      visibleSizes([...APPAREL_SIZES], undefined, (s) => s === "S"),
    ).toEqual(["S"]);
  });

  it("keeps the selected size visible even when it is not available", () => {
    expect(
      visibleSizes([...APPAREL_SIZES], "M", (s) => s === "S"),
    ).toEqual(["S", "M"]);
  });

  it("shows nothing when no size is available and none is selected", () => {
    expect(
      visibleSizes([...APPAREL_SIZES], undefined, () => false),
    ).toEqual([]);
  });

  it("shows every available size and preserves order", () => {
    expect(
      visibleSizes([...APPAREL_SIZES], undefined, (s) =>
        ["S", "L", "XL"].includes(s),
      ),
    ).toEqual(["S", "L", "XL"]);
  });
});

describe("product page size filter (live case: only an S variant)", () => {
  it("a product with only an S variant shows only S", () => {
    const product = stockProduct({ S: 1 });
    // The panel still receives the full template list …
    expect(displayedSizes(product)).toEqual([...APPAREL_SIZES]);
    // … but the selector only shows the available ones.
    const visible = visibleSizes(displayedSizes(product), undefined, (s) =>
      isSizeAvailable(product, "standard", s),
    );
    expect(visible).toEqual(["S"]);
  });

  it("a sold-out size is hidden too (availability means in stock)", () => {
    const product = stockProduct({ S: 1, M: 0 });
    const visible = visibleSizes(displayedSizes(product), undefined, (s) =>
      isSizeAvailable(product, "standard", s),
    );
    expect(visible).toEqual(["S"]);
  });
});

describe("SizeSelector is compact on phones", () => {
  it("renders smaller buttons on mobile and the current size on desktop", () => {
    const source = readFileSync(
      join(
        dirname(fileURLToPath(import.meta.url)),
        "..",
        "src",
        "components",
        "product",
        "VariantSelector.tsx",
      ),
      "utf8",
    );
    expect(source).toContain("h-9 min-w-11 px-2");
    expect(source).toContain("sm:h-11 sm:min-w-14 sm:px-3 sm:text-sm");
    expect(source).toContain("visible.map");
  });
});
