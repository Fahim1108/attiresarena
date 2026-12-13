import { describe, it, expect } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import {
  visibleSizes,
  SizeSelector,
} from "../src/components/product/VariantSelector";
import { APPAREL_SIZES } from "../src/lib/catalogue-dimensions";

/**
 * Size window (2026-12-13, Fahim): the product-page size row shows a
 * window of 5 sizes — the available ones enabled, neighbours shown
 * disabled (not selectable, fixed) — never the whole 13-size list.
 * S-only → S + M, L, XL, 2XL; a middle size gets 2 before + 2 after;
 * the window clamps at both ends of the list.
 */

/** The rendered <button> tag carrying the given aria-label, or null. */
function buttonTag(html: string, ariaLabel: string): string | null {
  const match = html.match(
    new RegExp(`<button[^>]*aria-label="${ariaLabel}"[^>]*>`),
  );
  return match ? match[0] : null;
}

function renderSelector(
  available: string[],
  value?: string,
  locked = false,
): string {
  return renderToStaticMarkup(
    createElement(SizeSelector, {
      sizes: [...APPAREL_SIZES],
      locked,
      value,
      onChange: () => {},
      isAvailable: (s: string) => available.includes(s),
    }),
  );
}

describe("size window (visibleSizes)", () => {
  it("anchor first (S only): S enabled + M, L, XL, 2XL fillers", () => {
    expect(
      visibleSizes([...APPAREL_SIZES], undefined, (s) => s === "S"),
    ).toEqual(["S", "M", "L", "XL", "2XL"]);
  });

  it("anchor second (M only): S, M, L, XL, 2XL", () => {
    expect(
      visibleSizes([...APPAREL_SIZES], undefined, (s) => s === "M"),
    ).toEqual(["S", "M", "L", "XL", "2XL"]);
  });

  it("anchor middle (XL only): M, L, XL, 2XL, 3XL", () => {
    expect(
      visibleSizes([...APPAREL_SIZES], undefined, (s) => s === "XL"),
    ).toEqual(["M", "L", "XL", "2XL", "3XL"]);
  });

  it("anchor last (10XL only): 6XL, 7XL, 8XL, 9XL, 10XL", () => {
    expect(
      visibleSizes([...APPAREL_SIZES], undefined, (s) => s === "10XL"),
    ).toEqual(["6XL", "7XL", "8XL", "9XL", "10XL"]);
  });

  it("anchor second-last (9XL only) clamps to the same 5 at the end", () => {
    expect(
      visibleSizes([...APPAREL_SIZES], undefined, (s) => s === "9XL"),
    ).toEqual(["6XL", "7XL", "8XL", "9XL", "10XL"]);
  });

  it("available sizes outside the window still render (S + 10XL)", () => {
    expect(
      visibleSizes([...APPAREL_SIZES], undefined, (s) =>
        ["S", "10XL"].includes(s),
      ),
    ).toEqual(["S", "M", "L", "XL", "2XL", "10XL"]);
  });

  it("window centres on the selected size; available sizes outside it stay", () => {
    expect(
      visibleSizes([...APPAREL_SIZES], "XL", (s) => s === "S"),
    ).toEqual(["S", "M", "L", "XL", "2XL", "3XL"]);
  });

  it("no window for non-canonical lists: old available-only behaviour", () => {
    expect(visibleSizes(["Medium"], undefined, () => true)).toEqual([
      "Medium",
    ]);
    expect(
      visibleSizes(["S", "M", "Medium"], undefined, (s) => s === "S"),
    ).toEqual(["S"]);
    expect(visibleSizes(["One Size"], undefined, () => true)).toEqual([
      "One Size",
    ]);
  });

  it("nothing available and nothing selected shows nothing", () => {
    expect(
      visibleSizes([...APPAREL_SIZES], undefined, () => false),
    ).toEqual([]);
  });

  it("selected size is kept visible even when nothing is available", () => {
    expect(visibleSizes([...APPAREL_SIZES], "M", () => false)).toEqual([
      "M",
    ]);
  });
});

describe("size window (rendered SizeSelector)", () => {
  it("S-only product renders 5 buttons: S enabled, M/L/XL/2XL disabled, greyed out, no strikethrough (Fahim, 2026-12-13)", () => {
    const html = renderSelector(["S"]);
    const s = buttonTag(html, "Size S");
    expect(s).not.toBe(null);
    expect(s).not.toContain("disabled");
    for (const label of [
      "Size M, sold out",
      "Size L, sold out",
      "Size XL, sold out",
      "Size 2XL, sold out",
    ]) {
      const tag = buttonTag(html, label);
      expect(tag).not.toBe(null);
      expect(tag).toContain("disabled");
      expect(tag).toContain("cursor-not-allowed");
      expect(tag).toContain("text-ink-muted/50");
      expect(tag).not.toContain("line-through");
    }
    expect(buttonTag(html, "Size 3XL, sold out")).toBe(null);
    expect(buttonTag(html, "Size 3XL")).toBe(null);
  });

  it("middle size (XL only) renders M..3XL, nothing outside the window", () => {
    const html = renderSelector(["XL"]);
    const xl = buttonTag(html, "Size XL");
    expect(xl).not.toBe(null);
    expect(xl).not.toContain("disabled");
    for (const label of [
      "Size M, sold out",
      "Size L, sold out",
      "Size 2XL, sold out",
      "Size 3XL, sold out",
    ]) {
      expect(buttonTag(html, label)).not.toBe(null);
    }
    expect(buttonTag(html, "Size S, sold out")).toBe(null);
    expect(buttonTag(html, "Size S")).toBe(null);
    expect(buttonTag(html, "Size 4XL, sold out")).toBe(null);
    expect(buttonTag(html, "Size 4XL")).toBe(null);
  });

  it("locked mode renders the same window, all buttons disabled", () => {
    const html = renderSelector(["S"], undefined, true);
    const s = buttonTag(html, "Size S");
    expect(s).not.toBe(null);
    expect(s).toContain("disabled");
    const m = buttonTag(html, "Size M, not available for this item");
    expect(m).not.toBe(null);
    expect(m).toContain("disabled");
  });
});
