import { describe, expect, it } from "vitest";
import { homepageSections } from "@/config/homepage";
import {
  HOMEPAGE_SECTIONS_SCHEMA,
  defaultHomepageSectionsConfig,
  homepageSectionsConfigOrDefault,
  parseHomepageSectionsConfig,
  resolveHomepageSections,
} from "@/lib/homepage-sections";

describe("homepage sections config", () => {
  it("defaults exactly match the current homepage layout", () => {
    const resolved = resolveHomepageSections(null);
    expect(resolved.map((section) => section.id)).toEqual(
      homepageSections.map((section) => section.id),
    );
    expect(resolved.map((section) => section.enabled)).toEqual(
      homepageSections.map((section) => section.enabled),
    );
    expect(defaultHomepageSectionsConfig().sections).toHaveLength(homepageSections.length);
  });

  it("falls back to defaults for missing or malformed values", () => {
    for (const value of [null, undefined, "nope", 42, {}, { version: 2, sections: [] }]) {
      expect(parseHomepageSectionsConfig(value)).toBeNull();
      expect(homepageSectionsConfigOrDefault(value)).toEqual(defaultHomepageSectionsConfig());
    }
  });

  it("honours saved order and visibility for built-in sections", () => {
    const resolved = resolveHomepageSections({
      version: 1,
      sections: [
        { kind: "builtin", id: "featured", enabled: true },
        { kind: "builtin", id: "hero", enabled: false },
        { kind: "builtin", id: "newsletter", enabled: true },
      ],
    });
    // Saved order first; built-ins missing from the layout are appended.
    expect(resolved.slice(0, 3).map((section) => section.id)).toEqual([
      "featured",
      "hero",
      "newsletter",
    ]);
    expect(resolved.find((section) => section.id === "hero")?.enabled).toBe(false);
    expect(resolved.find((section) => section.id === "newsletter")?.enabled).toBe(true);
    expect(resolved).toHaveLength(homepageSections.length);
  });

  it("resolves custom product and text sections", () => {
    const resolved = resolveHomepageSections({
      version: 1,
      sections: [
        {
          kind: "custom-products",
          id: "custom-winter",
          enabled: true,
          title: "Winter picks",
          subtitle: "Warm layers",
          categorySlug: "shirts",
          productIds: ["p1", "p2"],
          limit: 4,
        },
        {
          kind: "custom-text",
          id: "custom-note",
          enabled: true,
          title: "Visit us",
          text: "Rupatoli, Barishal",
          buttonLabel: "Shop now",
          buttonHref: "/shop",
        },
      ],
    });
    const products = resolved.find((section) => section.id === "custom-winter");
    expect(products?.type).toBe("custom-products");
    expect(products?.title).toBe("Winter picks");
    expect(products?.categorySlug).toBe("shirts");
    expect(products?.productIds).toEqual(["p1", "p2"]);
    expect(products?.limit).toBe(4);
    expect(products?.cta).toEqual({ label: "View All", href: "/category/shirts" });
    const text = resolved.find((section) => section.id === "custom-note");
    expect(text?.type).toBe("custom-text");
    expect(text?.text).toBe("Rupatoli, Barishal");
    expect(text?.cta).toEqual({ label: "Shop now", href: "/shop" });
  });

  it("rejects invalid layouts", () => {
    const invalid: unknown[] = [
      // Unknown built-in id.
      { version: 1, sections: [{ kind: "builtin", id: "nope", enabled: true }] },
      // Duplicate section.
      {
        version: 1,
        sections: [
          { kind: "builtin", id: "hero", enabled: true },
          { kind: "builtin", id: "hero", enabled: false },
        ],
      },
      // Custom section without a title.
      {
        version: 1,
        sections: [
          { kind: "custom-text", id: "custom-a", enabled: true, title: "", text: "x" },
        ],
      },
      // Button label without a link.
      {
        version: 1,
        sections: [
          {
            kind: "custom-text",
            id: "custom-a",
            enabled: true,
            title: "Hi",
            buttonLabel: "Go",
            buttonHref: "",
          },
        ],
      },
      // Unsafe link.
      {
        version: 1,
        sections: [
          {
            kind: "custom-text",
            id: "custom-a",
            enabled: true,
            title: "Hi",
            buttonLabel: "Go",
            buttonHref: "javascript:alert(1)",
          },
        ],
      },
      // Limit out of range.
      {
        version: 1,
        sections: [
          { kind: "custom-products", id: "custom-a", enabled: true, title: "Hi", limit: 99 },
        ],
      },
      // Too many custom sections.
      {
        version: 1,
        sections: Array.from({ length: 11 }, (_, i) => ({
          kind: "custom-text",
          id: `custom-${i}`,
          enabled: true,
          title: `Section ${i}`,
        })),
      },
    ];
    for (const value of invalid) {
      expect(HOMEPAGE_SECTIONS_SCHEMA.safeParse(value).success).toBe(false);
      expect(parseHomepageSectionsConfig(value)).toBeNull();
    }
  });

  it("accepts the default layout as a valid save payload", () => {
    expect(HOMEPAGE_SECTIONS_SCHEMA.safeParse(defaultHomepageSectionsConfig()).success).toBe(true);
  });
});
