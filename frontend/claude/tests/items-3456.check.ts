import { describe, expect, it } from "vitest";

import { header } from "../src/config/header";
import { queryProducts } from "../src/lib/catalog-query";
import { applyAnnouncementOverride } from "../src/lib/store-settings";
import type { Product } from "../src/types";

function product(overrides: Partial<Product>): Product {
  return {
    id: "p1",
    slug: "casual-shirt",
    name: "Casual shirt",
    status: "published",
    price: 450,
    categoryId: "cat-casual",
    brandId: "brand-1",
    tags: [],
    colors: [{ id: "standard", name: "Standard", hex: "#6B0202" }],
    sizes: ["M", "XS"],
    apparelSizing: true,
    variants: [
      { id: "v-m", sku: "v-m", colorId: "standard", size: "M", price: 450, stock: 0 },
      { id: "v-xs", sku: "v-xs", colorId: "standard", size: "XS", price: 450, stock: 1 },
    ],
    rating: { average: 0, count: 0 },
    createdAt: "2026-01-01T00:00:00.000Z",
    ...overrides,
  } as Product;
}

describe("shop in-stock filter (item 5)", () => {
  it("excludes a product whose only stock is a non-displayed size (XS)", () => {
    // Live Casual shirt: M stock 0, XS stock 1. XS is not a displayed
    // apparel size, so the card shows STOCK OUT and the In stock
    // filter must not list it.
    expect(queryProducts([product({})], [], [], { inStock: true }).total).toBe(0);
    expect(queryProducts([product({})], [], [], {}).total).toBe(1);
  });

  it("includes a product with stock in a displayed size", () => {
    const inStock = product({
      variants: [
        { id: "v-m", sku: "v-m", colorId: "standard", size: "M", price: 450, stock: 1 },
      ],
    });
    expect(queryProducts([inStock], [], [], { inStock: true }).total).toBe(1);
  });
});

describe("legacy free-shipping announcement (item 3)", () => {
  it("never renders the stored legacy text; Barishal message shows instead", () => {
    const merged = applyAnnouncementOverride(header, {
      announcement_bar: {
        text: "Free Shipping on Orders Over BDT 1,000/-",
        visible: true,
      },
    });
    expect(merged.announcement.left).toBe(header.announcement.left);
    expect(merged.announcement.left).toContain("৳50");
    expect(merged.announcement.enabled).toBe(true);
  });

  it("still applies a genuinely new stored announcement", () => {
    const merged = applyAnnouncementOverride(header, {
      announcement_bar: { text: "Eid sale is live", visible: true },
    });
    expect(merged.announcement.left).toBe("Eid sale is live");
  });
});
