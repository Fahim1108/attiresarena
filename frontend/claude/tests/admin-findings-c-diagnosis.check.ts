import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { canonicalSize } from "../src/lib/catalogue-dimensions";
import {
  displayedSizes,
  selectableStock,
  totalStock,
} from "../src/lib/product";
import { aggregateVariantStock } from "../src/lib/admin/catalog-variants";
import type { Product } from "../src/types";

const sourceRoot = join(dirname(fileURLToPath(import.meta.url)), "..", "src");

/**
 * Admin full-test findings, group C (2026-12-17): intermittent server
 * error, Casual shirt stock discrepancy, removed-route landings.
 */

function readSource(relativePath: string): string {
  return readFileSync(join(sourceRoot, relativePath), "utf8");
}

/**
 * Casual shirt, variant-level truth as recorded 2026-12-04: size M
 * stock 0, size XS stock 1 — but XS is not a selectable shop size.
 * Feed variant order is (color, size), so M sorts before XS and
 * sizes[0] is M.
 */
function casualShirtProduct(): Product {
  return {
    id: "cccccccc-cccc-4ccc-8ccc-ccccccccccc1",
    slug: "casual-shirt",
    name: "Casual shirt",
    shortDescription: "Casual shirt.",
    description: "Casual shirt.",
    categoryId: "dddddddd-dddd-4ddd-8ddd-ddddddddddd1",
    brandId: "",
    price: 45000,
    colors: [{ id: "standard", name: "Standard", hex: "#6B0202" }],
    sizes: ["M", "XS"],
    variants: [
      {
        id: "cccccccc-cccc-4ccc-8ccc-ccccccccccc1",
        sku: "cccccccc-cccc-4ccc-8ccc-ccccccccccc1",
        colorId: "standard",
        size: "M",
        price: 45000,
        stock: 0,
      },
      {
        id: "cccccccc-cccc-4ccc-8ccc-ccccccccccc2",
        sku: "cccccccc-cccc-4ccc-8ccc-ccccccccccc2",
        colorId: "standard",
        size: "XS",
        price: 45000,
        stock: 1,
      },
    ],
    imagesByColor: {},
    defaultImages: [{ src: "/x.jpg", alt: "Casual shirt" }],
    details: [],
    badges: [],
    isNewArrival: false,
    isFeatured: false,
    isBestSeller: false,
    rating: { average: 0, count: 0 },
    createdAt: "2026-11-15T00:00:00.000Z",
    tags: [],
    apparelSizing: true,
  };
}

describe("item 1: intermittent server error has a boundary and logging", () => {
  it("a root global-error boundary exists with retry and a stable log tag", () => {
    const source = readSource("app/global-error.tsx");
    expect(source).toContain('"use client"');
    expect(source).toContain("[attiresarena:global-error]");
    expect(source).toContain("reset()");
    expect(source).toContain("Try again");
  });

  it("the root layout degrades to the static config instead of throwing", () => {
    const source = readSource("app/layout.tsx");
    expect(source).toContain("[attiresarena:root-layout]");
    expect(source).toContain("defaultStorefrontSettings");
    expect(source).toContain("catch (error)");
  });

  it("proxy auth checks log and continue instead of throwing", () => {
    const source = readSource("proxy.ts");
    expect(source).toContain("[attiresarena:proxy-auth]");
    // The getUser call must only appear guarded inside try/catch —
    // a bare call here is worker-level and bypasses every error.tsx.
    expect(source).toMatch(/try \{\s*\n\s*await client\.auth\.getUser\(\);/);
    expect(source).toContain("catch (error)");
  });

  it("staffSession redirects on auth failure instead of throwing", () => {
    const source = readSource("lib/admin/access.ts");
    expect(source).toContain("[attiresarena:staff-session]");
    expect(source).not.toContain(
      'throw new Error("Unable to verify staff session.")',
    );
  });
});

describe("item 2: Casual shirt stock discrepancy, variant level", () => {
  it("XS is not a canonical shop size, so its stock can never be selected", () => {
    expect(canonicalSize("XS")).toBeUndefined();
    expect(canonicalSize("xs")).toBeUndefined();
    expect(canonicalSize("M")).toBe("M");
  });

  it("the storefront counts 0 selectable stock while total stock is 1", () => {
    const product = casualShirtProduct();
    expect(displayedSizes(product)).toEqual([
      "S",
      "M",
      "L",
      "XL",
      "2XL",
      "3XL",
      "4XL",
      "5XL",
      "6XL",
      "7XL",
      "8XL",
      "9XL",
      "10XL",
    ]);
    // STOCK OUT on the card/panel: only displayed sizes count.
    expect(selectableStock(product)).toBe(0);
    // The 1 the admin list shows: total across all variants.
    expect(totalStock(product)).toBe(1);
  });

  it("the admin list sums available across variants (the list's 1)", () => {
    const aggregate = aggregateVariantStock([
      {
        price_minor: 45000,
        sale_price_minor: null,
        active: true,
        inventory: {
          on_hand: 0,
          reserved: 0,
          available: 0,
          low_stock_threshold: 5,
        },
      },
      {
        price_minor: 45000,
        sale_price_minor: null,
        active: true,
        inventory: {
          on_hand: 1,
          reserved: 0,
          available: 1,
          low_stock_threshold: 5,
        },
      },
    ]);
    expect(aggregate.available).toBe(1);
    expect(aggregate.onHand).toBe(1);
  });

  it("both size editors warn about a non-selectable size", () => {
    const variantEditor = readSource(
      "components/admin/catalog/variant-editor.tsx",
    );
    expect(variantEditor).toContain("canonicalSize");
    expect(variantEditor).toContain("is not a shop size (S–10XL)");
    const mainSizesEditor = readSource(
      "components/admin/catalog/main-sizes-editor.tsx",
    );
    expect(mainSizesEditor).toContain("canonicalSize");
    expect(mainSizesEditor).toContain("is not a shop size (S–10XL)");
  });
});

describe("item 3: removed routes land on an explanation, not a silent bounce", () => {
  it("audit renders a removed-note page instead of redirecting", () => {
    const source = readSource("app/admin/(workspace)/audit/page.tsx");
    expect(source).not.toContain('redirect("/admin")');
    expect(source).toContain("removed from the admin panel");
    expect(source).toContain('href="/admin"');
  });

  it("intake routes redirect to their catalogue equivalents", () => {
    expect(
      readSource("app/admin/(workspace)/products/page.tsx"),
    ).toContain('redirect("/admin/catalog/products")');
    expect(
      readSource("app/admin/(workspace)/products/new/page.tsx"),
    ).toContain('redirect("/admin/catalog/products/new")');
    expect(
      readSource("app/admin/(workspace)/products/library/page.tsx"),
    ).toContain('redirect("/admin/catalog/products")');
    expect(
      readSource("app/admin/(workspace)/products/[id]/page.tsx"),
    ).toContain("redirect(`/admin/catalog/products/${id}`)");
  });

  it("admin 404 explains the staging-only tools", () => {
    const source = readSource("app/admin/not-found.tsx");
    expect(source).toContain("Page not found");
    expect(source).toContain("/admin/catalogue");
    expect(source).toContain("/admin/media");
    expect(source).toContain("staging-only tools");
    expect(source).toContain('href="/admin"');
  });
});
