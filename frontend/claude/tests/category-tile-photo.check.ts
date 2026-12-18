import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { storeCategories } from "../src/config/catalogue";
import { applyRepresentativePhotos } from "../src/services/adapters/owner-catalogue";
import type { Category, Product } from "../src/types";

/**
 * Category tiles — owner decision 2026-12-18: tall 4/5 frames so the
 * whole shirt shows (the old wide 1.8:1 homepage frame cropped
 * portrait photos top and bottom), and each tile shows a photo of one
 * of the shop's OWN products (no stock or Google photos).
 */

function read(path: string): string {
  return readFileSync(new URL(path, import.meta.url), "utf8");
}

function category(overrides: Partial<Category> & { id: string; slug: string; name: string }): Category {
  return {
    description: "",
    image: { src: "/images/categories/shirts.svg", alt: overrides.name },
    thumbnail: { src: "/images/mockup/category-shirts-check.svg", alt: overrides.name },
    sortOrder: 1,
    ...overrides,
  };
}

function product(overrides: Partial<Product> & { id: string; slug: string }): Product {
  return {
    name: overrides.slug,
    shortDescription: "",
    description: "",
    categoryId: "11111111-1111-4111-8111-111111111111",
    brandId: "",
    price: 350,
    colors: [{ id: "standard", name: "Standard", hex: "#6B0202" }],
    sizes: ["S"],
    variants: [
      { id: `${overrides.id}-v`, sku: overrides.id, colorId: "standard", size: "S", stock: 1 },
    ],
    imagesByColor: {},
    defaultImages: [{ src: `/api/product-media/${overrides.slug}.jpg`, alt: overrides.slug }],
    details: [],
    badges: [],
    isNewArrival: false,
    isFeatured: false,
    isBestSeller: false,
    rating: { average: 0, count: 0 },
    createdAt: "2026-12-18T08:00:00.000Z",
    tags: [],
    status: "published",
    ...overrides,
  };
}

const CASUAL_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const FORMAL_ID = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const SOLID_ID = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const CHECK_ID = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";
const FORMAL_SHIRTS_ID = "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee";
const PANTS_ID = "cat-pants";

function cats(): Category[] {
  return [
    category({ id: CASUAL_ID, slug: "casual-shirt", name: "Casual" }),
    category({ id: FORMAL_ID, slug: "formal-shirt", name: "Formal" }),
    category({ id: SOLID_ID, slug: "solid-shirt", name: "Solid" }),
    category({ id: CHECK_ID, slug: "check-shirt", name: "Check" }),
    // Duplicate "Formal shirts" row (live DB mess): never a tile
    // itself, but its products still belong to Formal by type key.
    category({ id: FORMAL_SHIRTS_ID, slug: "formal-shirts", name: "Formal shirts" }),
    category({ id: PANTS_ID, slug: "pants", name: "Pants" }),
  ];
}

describe("category tile frames are tall (4/5)", () => {
  it("homepage photo frame is 4/5 on phone and desktop, not the old wide ratios", () => {
    const css = read("../src/components/home/HomeBrowse.module.css");
    expect(css).toContain("aspect-ratio: 4 / 5");
    expect(css).not.toContain("aspect-ratio: 1.8");
    expect(css).not.toContain("aspect-ratio: 1.55");
  });

  it("CategoryCard tile variant matches the 4/5 frame", () => {
    const card = read("../src/components/category/CategoryCard.tsx");
    expect(card).toContain("aspect-[4/5]");
    expect(card).not.toContain("aspect-[8/9]");
  });
});

describe("representative category photos use the shop's own products", () => {
  it("picks the first listed product's photo for the category", () => {
    const products = [
      product({ id: "p-casual-1", slug: "casual-first", categoryId: CASUAL_ID }),
      product({ id: "p-casual-2", slug: "casual-second", categoryId: CASUAL_ID }),
    ];
    const [casual] = applyRepresentativePhotos(cats(), products);
    expect(casual?.thumbnail?.src).toBe("/api/product-media/casual-first.jpg");
  });

  it("keeps a photo the admin stored on the category itself", () => {
    const stored = category({
      id: CASUAL_ID,
      slug: "casual-shirt",
      name: "Casual",
      thumbnail: { src: "/api/product-media/category-casual.jpg", alt: "Casual" },
    });
    const products = [product({ id: "p-casual-1", slug: "casual-first", categoryId: CASUAL_ID })];
    const [result] = applyRepresentativePhotos([stored], products);
    expect(result?.thumbnail?.src).toBe("/api/product-media/category-casual.jpg");
  });

  it("keeps the mockup when the category has no products", () => {
    const result = applyRepresentativePhotos(cats(), []);
    const formal = result.find((c) => c.slug === "formal-shirt");
    expect(formal?.thumbnail?.src).toBe("/images/mockup/category-shirts-check.svg");
  });

  it("a sold-out product still represents its category (stock is ignored)", () => {
    const soldOut = product({
      id: "p-solid-1",
      slug: "solid-only",
      categoryId: SOLID_ID,
      variants: [{ id: "p-solid-1-v", sku: "p-solid-1", colorId: "standard", size: "S", stock: 0 }],
    });
    const result = applyRepresentativePhotos(cats(), [soldOut]);
    const solid = result.find((c) => c.slug === "solid-shirt");
    expect(solid?.thumbnail?.src).toBe("/api/product-media/solid-only.jpg");
  });

  it("a product assigned via secondary category matches", () => {
    const viaSecondary = product({
      id: "p-sec-1",
      slug: "check-via-secondary",
      categoryId: "cat-shirts",
      secondaryCategoryId: CHECK_ID,
    });
    const result = applyRepresentativePhotos(cats(), [viaSecondary]);
    const check = result.find((c) => c.slug === "check-shirt");
    expect(check?.thumbnail?.src).toBe("/api/product-media/check-via-secondary.jpg");
  });

  it("a product on a duplicate/mis-slugged row matches by type key", () => {
    const viaDuplicate = product({
      id: "p-dup-1",
      slug: "formal-via-duplicate",
      categoryId: FORMAL_SHIRTS_ID,
    });
    const result = applyRepresentativePhotos(cats(), [viaDuplicate]);
    const formal = result.find((c) => c.slug === "formal-shirt");
    expect(formal?.thumbnail?.src).toBe("/api/product-media/formal-via-duplicate.jpg");
  });

  it("skips a product with no photo in favour of the next one with a photo", () => {
    const noPhoto = product({ id: "p-casual-0", slug: "casual-no-photo", categoryId: CASUAL_ID, defaultImages: [] });
    const withPhoto = product({ id: "p-casual-1", slug: "casual-with-photo", categoryId: CASUAL_ID });
    const [casual] = applyRepresentativePhotos(cats(), [noPhoto, withPhoto]);
    expect(casual?.thumbnail?.src).toBe("/api/product-media/casual-with-photo.jpg");
  });

  it("leaves non-listing categories untouched", () => {
    const result = applyRepresentativePhotos(cats(), [
      product({ id: "p-pants-1", slug: "pants-1", categoryId: PANTS_ID }),
    ]);
    const pants = result.find((c) => c.slug === "pants");
    expect(pants?.thumbnail?.src).toBe("/images/mockup/category-shirts-check.svg");
  });

  it("the static config still carries the generic mockup as the fallback", () => {
    // The fallback the function detects: the six static thumbnails
    // are the same mockup file, so a category with no product keeps it.
    for (const slug of ["casual-shirt", "formal-shirt", "denim-shirt", "solid-shirt", "print-shirt", "check-shirt"]) {
      expect(storeCategories.find((c) => c.slug === slug)?.thumbnail?.src).toBe(
        "/images/mockup/category-shirts-check.svg",
      );
    }
  });
});
