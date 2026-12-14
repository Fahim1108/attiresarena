import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

/**
 * Rate-limit code fix (Approval A, 2026-12-14, base 5ba7017): the shop
 * tripped Cloudflare's 1000 req/10s rule on rapid refresh because one
 * refresh fired ~40-65 requests — mostly Next.js <Link> prefetches
 * (~20-35, every visible card/link prefetches its product RSC) plus a
 * second hover image per card that phones never use, plus media that
 * re-downloaded every 60s. This pins the three code changes:
 *
 * 1. prefetch={false} on every <Link> in the storefront files that render
 *    on the homepage / shop first paint (chrome + homepage + shop grid).
 *    Account / checkout / cart / product-detail links are intentionally
 *    left prefetched (single links, not the burst source).
 * 2. ProductCard renders the hover photo only after a real hover/focus,
 *    and the main photo only fades out once the hover photo is loaded.
 * 3. Product / brand / banner media cache 60s -> 24h (files are
 *    UUID-named, so a replacement upload gets a new URL). Review photos
 *    stay at 60s — out of the approved scope.
 *
 * These are structural pins on source (same style as
 * tests/test-product-delete-intake.check.ts). The live request count
 * still needs a browser network-tab capture after deploy — the numbers
 * here are code counts, not live measurements.
 */

function readSource(relativePath: string): string {
  return readFileSync(
    fileURLToPath(new URL(`../${relativePath}`, import.meta.url)),
    "utf8",
  );
}

/** Every <Link> opening tag in `source` must carry prefetch={false}. */
function linkTagsWithoutPrefetch(source: string): number[] {
  const missing: number[] = [];
  const re = /<Link\b/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(source)) !== null) {
    const gt = source.indexOf(">", m.index);
    if (!source.slice(m.index, gt).includes("prefetch")) {
      missing.push(source.slice(0, m.index).split("\n").length);
    }
  }
  return missing;
}

const PREFETCH_OFF_FILES = [
  "src/components/product/ProductCard.tsx",
  "src/components/category/CategoryCard.tsx",
  "src/components/brand/BrandCard.tsx",
  "src/components/layout/Header.tsx",
  "src/components/layout/MobileMenu.tsx",
  "src/components/layout/MobileBottomNav.tsx",
  "src/components/layout/Footer.tsx",
  "src/components/layout/Logo.tsx",
  "src/components/home/Hero.tsx",
  "src/components/home/HomeBrowse.tsx",
  "src/components/home/PromoBanners.tsx",
  "src/components/home/ShirtStyles.tsx",
  "src/components/home/ShopBySize.tsx",
  "src/components/catalog/CatalogView.tsx",
  "src/components/catalog/Pagination.tsx",
  "src/components/ui/Breadcrumbs.tsx",
  "src/components/ui/SectionHeading.tsx",
  "src/components/layout/SearchBar.tsx",
  "src/components/layout/CustomerMenu.tsx",
  "src/components/ui/Button.tsx",
];

describe("rate-limit fix: storefront prefetch off", () => {
  it("every <Link> in the homepage/shop/chrome files has prefetch={false}", () => {
    for (const file of PREFETCH_OFF_FILES) {
      expect(linkTagsWithoutPrefetch(readSource(file))).toEqual([]);
    }
  });

  it("no programmatic router.prefetch() calls exist in the storefront source", () => {
    // next/link prefetch is the only prefetch mechanism; a .prefetch() call
    // would bypass the per-Link pins above.
    const checked = [
      ...PREFETCH_OFF_FILES,
      "src/components/product/ProductCard.tsx",
    ];
    for (const file of new Set(checked)) {
      expect(readSource(file)).not.toContain(".prefetch(");
    }
  });
});

describe("rate-limit fix: hover image loads only on hover", () => {
  const card = () => readSource("src/components/product/ProductCard.tsx");

  it("the hover photo renders only after a real hover/focus", () => {
    expect(card()).toContain("hover && hoverActive && <SmartImage");
    expect(card()).toContain("onMouseEnter={() => setHoverActive(true)}");
    expect(card()).toContain("onFocus={() => setHoverActive(true)}");
  });

  it("the main photo fades out only once the hover photo has loaded", () => {
    expect(card()).toContain(
      'hover && hoverReady && "[@media(hover:hover)]:group-hover:opacity-0"',
    );
    expect(card()).toContain("onLoad={() => setHoverReady(true)}");
  });
});

describe("rate-limit fix: media cache 24h", () => {
  it("product, brand and banner delivery serve max-age=86400", () => {
    for (const file of [
      "src/lib/published-media-delivery.ts",
      "src/lib/brand-media-delivery.ts",
      "src/lib/banner-media-delivery.ts",
    ]) {
      expect(readSource(file)).toContain("public, max-age=86400");
      expect(readSource(file)).not.toContain("max-age=60");
    }
  });

  it("review-photo delivery is unchanged at 60s (out of the approved scope)", () => {
    expect(readSource("src/lib/review-photo-delivery.ts")).toContain(
      "public, max-age=60",
    );
  });
});
