import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import {
  PRODUCT_CARD_IMAGE_WIDTH,
  productCardImageSrc,
} from "../src/lib/media-variant";

/**
 * PageSpeed image-delivery fix (2026-12-04, mobile Performance 69):
 * product cards request the 640px variant, static campaign banners
 * go through the optimizer while admin banners stay direct, and
 * homepage grids no longer preload card photos over the banner LCP.
 */

function read(path: string): string {
  return readFileSync(new URL(path, import.meta.url), "utf8");
}

describe("productCardImageSrc", () => {
  it("appends the card width to published-media URLs", () => {
    expect(
      productCardImageSrc(
        "/api/product-media/55555555-5555-4555-8555-555555555555/66666666-6666-4666-8666-666666666666.jpg",
      ),
    ).toBe(
      `/api/product-media/55555555-5555-4555-8555-555555555555/66666666-6666-4666-8666-666666666666.jpg?w=${PRODUCT_CARD_IMAGE_WIDTH}`,
    );
    expect(PRODUCT_CARD_IMAGE_WIDTH).toBe(640);
  });

  it("leaves every other URL untouched", () => {
    for (const src of [
      "/banners/01_classic_brand.webp",
      "/images/placeholder.svg",
      "https://example.supabase.co/storage/v1/object/sign/x.jpg?token=abc",
      "/api/product-media/owner/file.jpg?w=828",
      "/api/review-photos/owner/file.jpg",
      "",
    ]) {
      expect(productCardImageSrc(src)).toBe(src);
    }
  });
});

describe("wiring pins", () => {
  it("product card uses the variant, gallery keeps the original", () => {
    const card = read("../src/components/product/ProductCard.tsx");
    expect(card).toContain("productCardImageSrc(main.src)");
    expect(card).toContain("productCardImageSrc(hover.src)");
    const gallery = read("../src/components/product/ProductGallery.tsx");
    expect(gallery).not.toContain("productCardImageSrc");
  });

  it("only static banners go through the optimizer", () => {
    const carousel = read("../src/components/home/BannerCarousel.tsx");
    expect(carousel).toContain("startsWith('/banners/')");
    expect(carousel).toContain("unoptimized={!staticBanner}");
    expect(carousel).toContain('sizes="100vw"');
  });

  it("homepage grids do not preload card photos; listing default stays", () => {
    const grid = read("../src/components/product/ProductGrid.tsx");
    expect(grid).toContain("priorityCount = 4");
    const homepage = read("../src/components/home/HomepageView.tsx");
    expect(homepage.match(/priorityCount=\{0\}/g)).toHaveLength(2);
  });
});
