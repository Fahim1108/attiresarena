import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const panel = readFileSync(
  join(dirname(fileURLToPath(import.meta.url)), "..", "src", "components", "product", "ProductPurchasePanel.tsx"),
  "utf8",
);

/**
 * Product page, owner decision 2026-12-20 (phone screenshot of
 * "Winter check Thrift shirt for Men"): the title must wrap naturally
 * instead of leaving a gap after the first words, "No reviews yet."
 * must not show when there are no reviews, the short description must
 * not sit under the price, and the spacing must be tight enough on
 * mobile that Add to Cart / Buy Now sit higher. The full description
 * still lives in the Description accordion below the fold.
 */
describe("product page compact header", () => {
  it("title wraps naturally, no text-balance gap", () => {
    // globals.css balances every h1/h2/h3, so the panel class alone
    // is not enough: the title needs an explicit wrap override.
    // (A Tailwind [text-wrap:normal] class compiles to an empty rule
    // here, and `normal` is not a valid text-wrap value at all —
    // the initial value is `wrap` — so the override is inline.)
    expect(panel).not.toContain("text-balance");
    expect(panel).toContain('textWrap: "wrap"');
  });

  it("no 'No reviews yet.' line under the title", () => {
    expect(panel).not.toContain("No reviews yet.");
  });

  it("rating row only renders when there is at least one review", () => {
    expect(panel).toContain("product.rating.count > 0");
  });

  it("short description is not shown under the price", () => {
    expect(panel).not.toContain("product.shortDescription");
  });

  it("header and panel spacing are tight on mobile", () => {
    expect(panel).toContain("space-y-4 sm:space-y-5");
    expect(panel).toContain("space-y-1.5");
  });
});
