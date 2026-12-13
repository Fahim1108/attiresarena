import { describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { officialShirtSizeGuide } from "../src/config/shirt-size-guide";
import { sizeGuideMeasurements } from "../src/components/product/SizeGuideTable";
import { SizeSelector } from "../src/components/product/VariantSelector";
import { ProductPurchasePanel } from "../src/components/product/ProductPurchasePanel";
import { CartProvider } from "../src/context/CartContext";
import { WishlistProvider } from "../src/context/WishlistContext";
import { ToastProvider } from "../src/context/ToastContext";
import type { Product, SizeGuide } from "../src/types";

vi.mock("next/link", () => ({
  default: ({
    href,
    children,
    ...props
  }: {
    href: string;
    children: React.ReactNode;
  }) => createElement("a", { href, ...props }, children),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: () => {} }),
}));

/**
 * Client feedback batch B (items 7, 10, 11, 12) — 2026-11-24, Fahim approved.
 * - (7) Product photo frame is taller (3/4) so tall portrait photos show the
 *   collar — on product cards and in the detail gallery.
 * - (10) CORRECTED 2026-11-25 (Fahim): the guide measurements go beside the
 *   "Size:" line for the selected size only, e.g. "Size: M (Chest 40,
 *   Length 28–29)" — nothing written in the option buttons below, which
 *   stay plain labels (S, M, L). Sizes with no guide row show just the label.
 * - (11) Product page has a Facebook share button + a copy-link button.
 * - (12) "Details & Care" is gone; only Description + Delivery & Returns
 *   remain. CORRECTED 2026-11-25 (Fahim): the size guide is a button just
 *   below the size selector that opens the table inline — no standalone
 *   section below the accordion. CORRECTED AGAIN 2026-11-25 (Fahim): the
 *   guide table is removed from the reviewOnly "Product details" section
 *   too, and the Size Guide button is a solid primary button so it stands
 *   out. CORRECTED AGAIN 2026-12-13 (Fahim): the Size Guide is NOT a
 *   button at all — an underlined text link below the size selector that
 *   opens the same table inline.
 */

function src(rel: string): string {
  return readFileSync(join(process.cwd(), "src", rel), "utf8");
}

describe("item 10: size-guide measurement mapping (feeds the Size line)", () => {
  it("maps the official guide to bracket text", () => {
    const m = sizeGuideMeasurements(officialShirtSizeGuide);
    expect(m["XL"]).toBe("Chest 44, Length 28–29");
    expect(m["S"]).toBe("Chest 38, Length 27–28");
    expect(m["6XL"]).toBe("Chest 54, Length 30–31");
  });

  it("omits sizes with no usable measurements", () => {
    const guide: SizeGuide = {
      id: "g",
      title: "G",
      unit: "inches",
      columns: ["Size", "Chest", "Length"],
      rows: [
        ["M", "40", "28–29"],
        ["Over Size", "50+", "Not specified"],
      ],
      notes: [],
    };
    const m = sizeGuideMeasurements(guide);
    expect(m["M"]).toBe("Chest 40, Length 28–29");
    expect(m["Over Size"]).toBe("Chest 50+");
  });

  it("omits a size that is absent from the guide entirely", () => {
    expect(sizeGuideMeasurements(officialShirtSizeGuide)["11XL"]).toBeUndefined();
  });
});

describe("item 10 (corrected 2026-11-25): measurements beside the Size line", () => {
  const measurements = {
    S: "Chest 38, Length 27–28",
    M: "Chest 40, Length 28–29",
    L: "Chest 42, Length 28–29",
    XL: "Chest 44, Length 28–29",
  };

  function renderSelector(
    isAvailable: (s: string) => boolean,
    value: string | undefined,
    m: Record<string, string> = measurements,
  ): string {
    return renderToStaticMarkup(
      createElement(SizeSelector, {
        sizes: ["S", "M", "L", "XL"],
        value,
        onChange: () => {},
        isAvailable,
        measurements: m,
      }),
    );
  }

  it("shows just the selected size with its measurements beside Size:", () => {
    const html = renderSelector((s) => s === "M", "M");
    expect(html).toContain("M (Chest 40, Length 28–29)");
    // The buttons stay plain labels: no measurement inside any button.
    expect(html).not.toContain("(Chest 40, Length 28–29)</button>");
    expect(html).toContain(">M</button>");
    // No other size appears in the Size line.
    expect(html).not.toContain("S (Chest 38");
  });

  it("shows only the selected size when several are in stock", () => {
    const html = renderSelector((s) => s === "S" || s === "L", "L");
    expect(html).toContain("L (Chest 42, Length 28–29)");
    expect(html).not.toContain("S (Chest 38");
    expect(html).not.toContain("(Chest 38, Length 27–28)</button>");
  });

  it("shows just the label when the selected size has no guide row", () => {
    const html = renderSelector((s) => s === "M", "M", {});
    expect(html).toContain(">M</button>");
    expect(html).not.toContain("(");
  });

  it("shows 'Select a size' with no measurements before a size is picked", () => {
    const html = renderSelector((s) => s === "S" || s === "M", undefined);
    expect(html).toContain("Select a size");
    expect(html).not.toContain("(");
  });
});

describe("item 7: taller 3/4 photo frame", () => {
  it("product cards keep 3/4 from sm up", () => {
    const card = src("components/product/ProductCard.tsx");
    expect(card).toContain("sm:aspect-[3/4]");
  });

  it("detail gallery keeps 3/4 from sm up", () => {
    const gallery = src("components/product/ProductGallery.tsx");
    expect(gallery).toContain("sm:aspect-[3/4]");
  });

  it("loading skeletons match the 3/4 frame from sm up", () => {
    const skeleton = src("components/ui/LoadingSkeleton.tsx");
    expect(skeleton).toContain("sm:aspect-[3/4]");
  });
});

describe("mobile: shorter 4/5 frame, photo fills it, size badge clear of the collar", () => {
  it("product cards use a 4/5 frame on phones, 3/4 from sm up", () => {
    const card = src("components/product/ProductCard.tsx");
    expect(card).toContain("aspect-[4/5] sm:aspect-[3/4]");
    expect(card).not.toContain("aspect-[3/5]");
  });

  it("card photos fill the frame on phones (object-cover), whole photo from sm up", () => {
    const card = src("components/product/ProductCard.tsx");
    expect(card).toContain("object-cover sm:object-contain");
  });

  it("badge stack keeps its position on phones, unchanged from sm up", () => {
    const card = src("components/product/ProductCard.tsx");
    expect(card).toContain("left-3 top-2");
    expect(card).toContain("sm:left-2.5 sm:top-2.5");
    expect(card).toContain("ProductSizeBadge");
  });

  it("size badge is a straight pill on phones, back in the stack from sm up", () => {
    const card = src("components/product/ProductCard.tsx");
    expect(card).not.toContain("-rotate-45");
    expect(card).toContain("sm:hidden");
    expect(card).toContain("hidden flex-col");
    expect(card).toContain("sm:flex");
    // Straight pill inset 4px left / 4px top (Fahim, 2026-12-04: chose
    // straight over diagonal, thicker capsule, then slightly left and up).
    expect(card).toContain("left-1 top-1");
    // Sold out covers the whole photo: light blur overlay + STOCK OUT across the middle.
    expect(card).toContain("backdrop-blur-[2px]");
    expect(card).toContain("Stock out");
  });

  it("size badge is a small pill on phones, same size from sm up, and stays round", () => {
    const badge = src("components/product/ProductSizeBadge.tsx");
    // Fahim, 2026-12-04: live badge rendered huge (3XL oval); shrink to
    // the approved mockup proportion, fixed height so it cannot balloon.
    expect(badge).toContain("h-6 min-w-6");
    expect(badge).toContain("px-2 text-[10px] leading-none");
    expect(badge).not.toContain("min-h-9");
    expect(badge).toContain("rounded-full");
    // Fahim, 2026-12-04: PC badge showed big; no sm: upscale, PC matches
    // the small mobile size (h-6, text-[10px], px-2) at every width.
    expect(badge).not.toContain("sm:min-h-");
    expect(badge).not.toContain("sm:min-w-");
    expect(badge).not.toContain("sm:text-xs");
  });

  it("detail gallery uses the shorter mobile frame too", () => {
    const gallery = src("components/product/ProductGallery.tsx");
    expect(gallery).toContain("aspect-[4/5] w-full shrink-0 snap-center cursor-zoom-in sm:aspect-[3/4]");
    expect(gallery).not.toContain("aspect-[3/5]");
  });

  it("gallery photos fill the frame on phones, whole photo from sm up", () => {
    const gallery = src("components/product/ProductGallery.tsx");
    expect(gallery).toContain("object-cover transition-transform duration-200 sm:object-contain");
  });
});

describe("item 11: product share", () => {
  it("purchase panel has Facebook share + copy link", () => {
    const panel = src("components/product/ProductPurchasePanel.tsx");
    expect(panel).toContain("https://www.facebook.com/sharer/sharer.php?u=");
    expect(panel).toContain("Share on Facebook");
    expect(panel).toContain("Copy link");
    expect(panel).toContain("navigator.clipboard.writeText");
  });
});

describe("item 12: accordion without Details & Care", () => {
  it("product page has no Details & Care accordion item", () => {
    const page = src("app/(store)/product/[slug]/page.tsx");
    expect(page).not.toContain("Details & Care");
    expect(page).toContain('id: "description"');
    expect(page).toContain('id: "delivery"');
  });

  it("size guide is an underlined text link below the size selector, not a standalone section (Fahim, 2026-12-13)", () => {
    const page = src("app/(store)/product/[slug]/page.tsx");
    expect(page).not.toContain('aria-labelledby="size-guide"');
    expect(page).not.toContain('<h2 id="size-guide"');
    // The reviewOnly "Product details" section carries no guide table either
    // (Fahim, 2026-11-25: "Product diye size guide ta bad dao").
    expect(page).not.toContain("SizeGuideTable");
    expect(page).toContain('id="review-details"');
    const panel = src("components/product/ProductPurchasePanel.tsx");
    // The link sits right after the size selector and toggles the table.
    // (lastIndexOf: the first "Size Guide" mention is the state comment.)
    expect(panel.lastIndexOf("Size Guide")).toBeGreaterThan(
      panel.indexOf("<SizeSelector"),
    );
    expect(panel).toContain('aria-expanded={sizeGuideOpen}');
    expect(panel).toContain('aria-controls="product-size-guide"');
    expect(panel).toContain("{sizeGuideOpen && (");
    expect(panel).toContain("<SizeGuideTable guide={sizeGuide} />");
  });
});

/* eslint-disable react/no-children-prop -- React 19 types require children in the props object for createElement with these providers. */
describe("item 12 (size guide link): toggle renders collapsed", () => {
  function guideProduct(): Product {
    return {
      id: "11111111-1111-4111-8111-111111111111",
      slug: "guide-shirt",
      name: "Guide Shirt",
      shortDescription: "A shirt.",
      description: "A shirt.",
      categoryId: "44444444-4444-4444-8444-444444444444",
      brandId: "",
      price: 2500,
      colors: [{ id: "standard", name: "Standard", hex: "#6B0202" }],
      sizes: ["S", "M"],
      variants: [
        {
          id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1",
          sku: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1",
          colorId: "standard",
          size: "S",
          price: 2500,
          stock: 2,
        },
        {
          id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2",
          sku: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2",
          colorId: "standard",
          size: "M",
          price: 2500,
          stock: 1,
        },
      ],
      imagesByColor: {},
      defaultImages: [{ src: "/x.jpg", alt: "Guide Shirt" }],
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

  it("shows the Size Guide link collapsed, with no table until opened", () => {
    const product = guideProduct();
    const html = renderToStaticMarkup(
      createElement(ToastProvider, {
        children: createElement(WishlistProvider, {
          approvedProductIds: [product.id],
          children: createElement(CartProvider, {
            approvedProducts: [product],
            approvedVariantIds: product.variants.map((v) => v.id),
            initialItems: [],
            children: createElement(ProductPurchasePanel, {
              product,
              colorId: "standard",
              onColorChange: () => {},
              sizeGuide: officialShirtSizeGuide,
            }),
          }),
        }),
      }),
    );
    expect(html).toContain("Size Guide");
    expect(html).toContain('aria-expanded="false"');
    // The Size Guide is an underlined text link, not a filled button
    // (Fahim, 2026-12-13: no complete button, underlined text instead).
    // It is still a <button> element (it toggles the table), only styled
    // as text — so the toggle behaviour and aria wiring are unchanged.
    const button = html.match(
      /<button[^>]*aria-controls="product-size-guide"[^>]*>Size Guide<\/button>/,
    );
    expect(button).not.toBeNull();
    expect(button?.[0]).toContain("underline");
    expect(button?.[0]).not.toContain("bg-primary");
    // The guide table stays hidden until the link is opened.
    expect(html).not.toContain(officialShirtSizeGuide.title);
  });
});
/* eslint-enable react/no-children-prop */
