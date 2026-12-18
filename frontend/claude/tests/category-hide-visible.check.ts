import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { dataSource } from "@/services/adapters";
import { storeCategories } from "../src/config/catalogue";
import {
  mergeDbCategories,
  type CategoryRow,
} from "../src/lib/store-settings";
import { queryProducts } from "../src/lib/catalog-query";
import {
  categoryNavItems,
  childCategories,
  isProductListingCategory,
  isPromotedShirtCategory,
  primaryCategoryGroups,
  secondaryCategories,
  shirtTypeKey,
  subcategoryChipGroup,
  topLevelCategories,
} from "../src/lib/category-hierarchy";
import type { Category, Product } from "../src/types";

/**
 * Hide/visible fixes (2026-12-13, HIDE_AUDIT_20261213.md):
 * Fix A — hiding a primary in admin really hides it everywhere
 * (merge drops static rows with no published DB row once the read
 * succeeds; a failed read keeps the static fallback).
 * Fix B — a secondary added in admin is first-class on the
 * storefront (chips, nav, its own listing page), not just the six
 * promoted shirt types.
 *
 * Owner decision 2026-12-18: the six shirt types are main
 * categories now; Shirts as a parent is retired. Oxford (the Fix B
 * fixture secondary) hangs under Casual instead of Shirts.
 */

const CASUAL_ID = "40000000-0000-4000-8000-000000000001";
const FORMAL_ID = "40000000-0000-4000-8000-000000000002";
const CHECK_ID = "40000000-0000-4000-8000-000000000003";
const DENIM_ID = "40000000-0000-4000-8000-000000000004";
const SOLID_ID = "40000000-0000-4000-8000-000000000005";
const PRINT_ID = "40000000-0000-4000-8000-000000000006";
const OXFORD_ID = "50000000-0000-4000-8000-000000000001";
const SNEAKERS_DB_ID = "80000000-0000-4000-8000-000000000001";
const WHITE_ID = "80000000-0000-4000-8000-000000000002";

function row(overrides: Partial<CategoryRow>): CategoryRow {
  return {
    id: CASUAL_ID,
    parent_id: null,
    name: "Casual",
    slug: "casual-shirt",
    published: true,
    description: "",
    image_storage_path: null,
    banner_storage_path: null,
    seo_title: null,
    seo_description: null,
    sort_position: 0,
    ...overrides,
  };
}

function category(overrides: Partial<Category> & { id: string; slug: string; name: string }): Category {
  return {
    description: "",
    image: { src: "/x.svg", alt: overrides.name },
    sortOrder: 1,
    ...overrides,
  };
}

/** Live-shaped published rows: the six promoted types + Oxford under Casual + the rest. */
function fullRows(): CategoryRow[] {
  return [
    row({ id: CASUAL_ID, name: "Casual", slug: "casual-shirt", sort_position: 1 }),
    row({ id: FORMAL_ID, name: "Formal", slug: "formal-shirt", sort_position: 2 }),
    row({ id: DENIM_ID, name: "Denim", slug: "denim-shirt", sort_position: 3 }),
    row({ id: SOLID_ID, name: "Solid", slug: "solid-shirt", sort_position: 4 }),
    row({ id: PRINT_ID, name: "Print", slug: "print-shirt", sort_position: 5 }),
    row({ id: CHECK_ID, name: "Check", slug: "check-shirt", sort_position: 6 }),
    row({ id: OXFORD_ID, parent_id: CASUAL_ID, name: "Oxford shirt", slug: "oxford-shirt", sort_position: 1 }),
    row({ id: "33333333-3333-4333-8333-333333333333", name: "Pants", slug: "pants", sort_position: 7 }),
    row({ id: SNEAKERS_DB_ID, name: "Sneakers", slug: "sneakers", sort_position: 8 }),
    row({ id: WHITE_ID, parent_id: SNEAKERS_DB_ID, name: "White Sneakers", slug: "white-sneakers", sort_position: 1 }),
    row({ id: "80000000-0000-4000-8000-000000000006", name: "Belt", slug: "belts", sort_position: 9 }),
    row({ id: "80000000-0000-4000-8000-000000000007", name: "Wallet", slug: "wallets", sort_position: 10 }),
    row({ id: "80000000-0000-4000-8000-000000000008", name: "Watches", slug: "watches", sort_position: 11 }),
  ];
}

describe("Fix A — primary hide is a rule, not a gate accident", () => {
  it("read-ok + primary unpublished → dropped from the merged list", () => {
    // Pants/Belt/Wallet/Watches have no published row: Fahim hid
    // them (or never created them) — only the four types, Sneakers
    // (+ White Sneakers) survive.
    const merged = mergeDbCategories(
      storeCategories,
      fullRows().filter((r) =>
        ["casual-shirt", "formal-shirt", "denim-shirt", "check-shirt", "sneakers", "white-sneakers"].includes(r.slug),
      ),
      { readOk: true },
    );
    expect(merged.map((c) => c.slug)).toEqual([
      "casual-shirt",
      "formal-shirt",
      "denim-shirt",
      "check-shirt",
      "sneakers",
      "white-sneakers",
    ]);
    expect(merged.find((c) => c.slug === "pants")).toBeUndefined();
    expect(merged.find((c) => c.slug === "belts")).toBeUndefined();
    expect(merged.find((c) => c.slug === "watches")).toBeUndefined();
  });

  it("read-failed → static fallback retained (empty rows, no readOk)", () => {
    // A failed read returns no rows: the static config is the
    // fallback, so the full eleven-row taxonomy still renders.
    expect(mergeDbCategories(storeCategories, []).map((c) => c.slug)).toContain("pants");
    expect(
      mergeDbCategories(storeCategories, [], { readOk: false }).map((c) => c.slug),
    ).toContain("pants");
    // With published rows the DB owns the taxonomy — the six types
    // ARE primary slugs now, so the gate is on as soon as any of
    // them is published, with or without readOk.
    const rows = [
      row({ id: CASUAL_ID, parent_id: null, name: "Casual", slug: "casual-shirt", sort_position: 1 }),
      row({ id: FORMAL_ID, parent_id: null, name: "Formal", slug: "formal-shirt", sort_position: 2 }),
      row({ id: CHECK_ID, parent_id: null, name: "Check", slug: "check-shirt", sort_position: 3 }),
    ];
    expect(mergeDbCategories(storeCategories, rows).map((c) => c.slug)).toEqual([
      "casual-shirt",
      "formal-shirt",
      "check-shirt",
    ]);
    expect(
      mergeDbCategories(storeCategories, rows, { readOk: false }).map((c) => c.slug),
    ).toEqual(["casual-shirt", "formal-shirt", "check-shirt"]);
    expect(
      mergeDbCategories(storeCategories, rows, { readOk: true }).map((c) => c.slug),
    ).toEqual(["casual-shirt", "formal-shirt", "check-shirt"]);
  });

  it("read-ok + zero published rows → empty taxonomy, not the static list", () => {
    expect(mergeDbCategories(storeCategories, [], { readOk: true })).toEqual([]);
  });

  it("read-ok + a type unpublished → dropped, the rest kept", () => {
    const merged = mergeDbCategories(
      storeCategories,
      fullRows().filter((r) =>
        ["casual-shirt", "formal-shirt", "denim-shirt"].includes(r.slug),
      ),
      { readOk: true },
    );
    expect(merged.find((c) => c.slug === "casual-shirt")).toBeDefined();
    expect(merged.find((c) => c.slug === "check-shirt")).toBeUndefined();
  });

  it("read-ok + new secondary published → present with DB id and merged parent id", () => {
    const merged = mergeDbCategories(storeCategories, fullRows(), { readOk: true });
    const oxford = merged.find((c) => c.slug === "oxford-shirt")!;
    expect(oxford.id).toBe(OXFORD_ID);
    // Casual is a promoted type, so its merged id is its DB uuid —
    // the secondary maps to that, not to a static id.
    expect(oxford.parentId).toBe(CASUAL_ID);
    expect(oxford.name).toBe("Oxford shirt");
  });

  it("a DB-parented child maps to its parent's merged id", () => {
    const merged = mergeDbCategories(
      storeCategories,
      [
        row({ id: SNEAKERS_DB_ID, name: "Sneakers", slug: "sneakers", sort_position: 1 }),
        row({ id: WHITE_ID, parent_id: SNEAKERS_DB_ID, name: "White Sneakers", slug: "white-sneakers", sort_position: 1 }),
      ],
      { readOk: true },
    );
    expect(merged.find((c) => c.slug === "white-sneakers")?.parentId).toBe("cat-sneakers");
    expect(childCategories(merged, "cat-sneakers").map((c) => c.slug)).toEqual([
      "white-sneakers",
    ]);
  });

  it("an unknown parent id is left untouched, so the child stays hidden from tiles", () => {
    const merged = mergeDbCategories(
      storeCategories,
      [
        row({
          id: "44444444-4444-4444-8444-444444444444",
          parent_id: "60000000-0000-4000-8000-000000000001",
          name: "Hoodies",
          slug: "hoodies",
        }),
      ],
      { readOk: true },
    );
    const hoodies = merged.find((c) => c.slug === "hoodies")!;
    expect(hoodies.parentId).toBe("60000000-0000-4000-8000-000000000001");
    expect(topLevelCategories(merged).map((c) => c.slug)).not.toContain("hoodies");
  });
});

describe("Fix B — new secondaries are first-class", () => {
  const merged = mergeDbCategories(storeCategories, fullRows(), { readOk: true });
  const casual = merged.find((c) => c.slug === "casual-shirt")!;
  const oxford = merged.find((c) => c.slug === "oxford-shirt")!;
  const sneakers = merged.find((c) => c.slug === "sneakers")!;

  it("Oxford appears in Casual secondaries", () => {
    expect(secondaryCategories(merged, casual).map((c) => c.slug)).toEqual([
      "oxford-shirt",
    ]);
  });

  it("Oxford appears in the Casual chip group and in nav children", () => {
    const group = subcategoryChipGroup(casual, merged)!;
    expect(group.parent.slug).toBe("casual-shirt");
    expect(group.items.map((c) => c.slug)).toContain("oxford-shirt");
    const nav = categoryNavItems(merged);
    const casualNav = nav.find((n) => n.href === "/category/casual-shirt")!;
    expect(casualNav.children?.map((c) => c.href)).toContain("/category/oxford-shirt");
  });

  it("Oxford's own page chip group leads back to Casual with its siblings", () => {
    const group = subcategoryChipGroup(oxford, merged)!;
    expect(group.parent.slug).toBe("casual-shirt");
    expect(group.items.map((c) => c.slug)).toEqual([
      "oxford-shirt",
    ]);
  });

  it("staging duplicates still never tile", () => {
    const messy = mergeDbCategories(
      storeCategories,
      [
        row({ id: "22566784-0723-4cef-8e1e-7007084306d9", name: "Formal shirts", slug: "formal-shirts", sort_position: 1 }),
        row({ id: "f7a3f419-40c8-42aa-a39c-cad87677c4c7", name: "Casual shirt", slug: "staging-category-f7a3f419-40c8-42aa-a39c-cad87677c4c7", sort_position: 2 }),
        row({ id: CHECK_ID, name: "check shirt", slug: "check-shirt", sort_position: 3 }),
        row({ id: DENIM_ID, name: "Denim shirt", slug: "denim-shirt", sort_position: 4 }),
      ],
      { readOk: true },
    );
    // No Shirts row in this fixture — and none in the taxonomy any more.
    expect(messy.find((c) => c.slug === "shirts")).toBeUndefined();
    expect(topLevelCategories(messy).map((c) => c.slug)).toEqual([
      "check-shirt",
      "denim-shirt",
    ]);
    expect(topLevelCategories(messy).map((c) => c.slug)).not.toContain(
      "staging-category-f7a3f419-40c8-42aa-a39c-cad87677c4c7",
    );
    expect(topLevelCategories(messy).map((c) => c.slug)).not.toContain("formal-shirts");
  });

  it("a secondary under Sneakers appears under Sneakers, never top-level", () => {
    expect(secondaryCategories(merged, sneakers).map((c) => c.slug)).toEqual([
      "white-sneakers",
    ]);
    expect(topLevelCategories(merged).map((c) => c.slug)).not.toContain("white-sneakers");
    expect(topLevelCategories(merged).map((c) => c.slug)).toEqual([
      "casual-shirt",
      "formal-shirt",
      "denim-shirt",
      "solid-shirt",
      "print-shirt",
      "check-shirt",
      "pants",
      "sneakers",
      "belts",
      "wallets",
      "watches",
    ]);
  });

  it("a new secondary's products list under its parent type page and its own page, never under Pants", () => {
    const cats: Category[] = [
      category({ id: CASUAL_ID, slug: "casual-shirt", name: "Casual" }),
      category({ id: OXFORD_ID, slug: "oxford-shirt", name: "Oxford shirt", parentId: CASUAL_ID }),
      category({ id: "cat-pants", slug: "pants", name: "Pants" }),
    ];
    const products: Product[] = [
      {
        name: "oxford-1",
        shortDescription: "",
        description: "",
        categoryId: CASUAL_ID,
        secondaryCategoryId: OXFORD_ID,
        brandId: "",
        price: 450,
        colors: [{ id: "standard", name: "Standard", hex: "#6B0202" }],
        sizes: ["M"],
        variants: [{ id: "ox-v", sku: "ox", colorId: "standard", size: "M", stock: 1 }],
        imagesByColor: {},
        defaultImages: [{ src: "/x.jpg", alt: "oxford-1" }],
        details: [],
        badges: [],
        isNewArrival: false,
        isFeatured: false,
        isBestSeller: false,
        rating: { average: 0, count: 0 },
        createdAt: "2026-11-18T10:00:00.000Z",
        tags: [],
        status: "published",
        id: "p-oxford",
        slug: "oxford-1",
      },
    ];
    expect(
      queryProducts(products, cats, [], { categorySlugs: ["oxford-shirt"] }).items.map((p) => p.slug),
    ).toEqual(["oxford-1"]);
    expect(
      queryProducts(products, cats, [], { categorySlugs: ["casual-shirt"] }).items.map((p) => p.slug),
    ).toEqual(["oxford-1"]);
    expect(
      queryProducts(products, cats, [], { categorySlugs: ["pants"] }).total,
    ).toBe(0);
    // A product assigned to the secondary alone (legacy direct
    // assignment, not the form flow) lists on its own page only —
    // the parent page aggregates through the primary assignment.
    const legacy = [{ ...products[0]!, categoryId: OXFORD_ID, secondaryCategoryId: undefined }];
    expect(
      queryProducts(legacy, cats, [], { categorySlugs: ["oxford-shirt"] }).total,
    ).toBe(1);
    expect(
      queryProducts(legacy, cats, [], { categorySlugs: ["casual-shirt"] }).total,
    ).toBe(0);
  });

  it("isProductListingCategory: promoted types and their secondaries list, everything else is Coming Soon", () => {
    expect(isProductListingCategory(casual, merged)).toBe(true);
    expect(
      isProductListingCategory(merged.find((c) => c.slug === "formal-shirt")!, merged),
    ).toBe(true);
    expect(isProductListingCategory(oxford, merged)).toBe(true);
    expect(isProductListingCategory(merged.find((c) => c.slug === "pants")!, merged)).toBe(false);
    expect(isProductListingCategory(sneakers, merged)).toBe(false);
    expect(
      isProductListingCategory(merged.find((c) => c.slug === "white-sneakers")!, merged),
    ).toBe(false);
    // Legacy third level: child of a secondary, never a listing page.
    expect(
      isProductListingCategory(
        category({ id: "legacy-id", slug: "test-subject", name: "test subject", parentId: OXFORD_ID }),
        merged,
      ),
    ).toBe(false);
  });
});

describe("Fix A + B end to end (adapter)", () => {
  const oxfordProduct = {
    id: "30000000-0000-4000-8000-000000000005",
    slug: "oxford-1",
    name: "Oxford shirt",
    description: "A thrift oxford shirt.",
    category_id: CASUAL_ID,
    secondary_category_id: OXFORD_ID,
    highlights: [],
    tags: [],
    badges: [],
    created_at: "2026-11-19T00:00:00Z",
    published_at: "2026-11-19T00:00:00Z",
    youtube_video_id: null,
    seo_title: null,
    seo_description: null,
    meta_keywords: null,
    variants: [
      { id: "50000000-0000-4000-8000-000000000005", size: "M", color: "Navy", price_minor: 45000, sale_price_minor: null, available: 1 },
    ],
    media: [
      { path: "60000000-0000-4000-8000-000000000001/70000000-0000-4000-8000-000000000001.jpg", alt: "Oxford shirt" },
    ],
  };
  // Pants/Belt/Wallet/Watches are unpublished: the categories read
  // returns no rows for them, so they must vanish everywhere.
  const visibleRows = fullRows().filter((r) =>
    ["casual-shirt", "formal-shirt", "denim-shirt", "solid-shirt", "print-shirt", "check-shirt", "oxford-shirt", "sneakers", "white-sneakers"].includes(r.slug),
  );

  beforeEach(() => {
    vi.stubEnv("VERCEL_ENV", "production");
    vi.stubEnv("CLAUDE_DESIGN_PREVIEW", "1");
    vi.stubEnv("SUPABASE_URL", "https://euoannuvovsbwxjqnriw.supabase.co");
    vi.stubEnv("SUPABASE_PUBLISHABLE_KEY", "sb_publishable_isolated_unit_fixture");
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        if (url.includes("/rest/v1/categories"))
          return new Response(JSON.stringify(visibleRows), { status: 200 });
        if (url.includes("/rpc/published_admin_catalogue"))
          return new Response(JSON.stringify([oxfordProduct]), { status: 200 });
        return new Response(JSON.stringify([]), { status: 200 });
      }),
    );
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it("hides Pants everywhere and lists the new Oxford secondary", async () => {
    const categories = await dataSource.getCategories();
    expect(await dataSource.getCategoryBySlug("pants")).toBeNull();
    expect(topLevelCategories(categories).map((c) => c.slug)).toEqual([
      "casual-shirt",
      "formal-shirt",
      "denim-shirt",
      "solid-shirt",
      "print-shirt",
      "check-shirt",
      "sneakers",
    ]);
    expect((await dataSource.getCategoryBySlug("oxford-shirt"))?.available).toBe(true);
    const oxford = await dataSource.getProducts({ categorySlugs: ["oxford-shirt"] });
    expect(oxford.items.map((p) => p.slug)).toEqual(["oxford-1"]);
    const casual = await dataSource.getProducts({ categorySlugs: ["casual-shirt"] });
    expect(casual.items.map((p) => p.slug)).toContain("oxford-1");
    // Navigation: Casual carries Oxford as a child; Pants is gone.
    const settings = await dataSource.getStorefrontSettings();
    const navLabels = settings.header.navigation.map((n) => n.label);
    expect(navLabels).not.toContain("Pants");
    const casualNav = settings.header.navigation.find((n) => n.href === "/category/casual-shirt")!;
    expect(casualNav.children?.map((c) => c.href)).toContain("/category/oxford-shirt");
  });

  it("falls back to the static list when the categories read fails", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("offline")));
    expect((await dataSource.getCategoryBySlug("pants"))?.available).toBe(false);
    // The feed failed too: nothing is published, so no type page
    // is available, and the outage flag is honest about it.
    expect((await dataSource.getCategoryBySlug("casual-shirt"))?.available).toBe(false);
    expect((await dataSource.getCategoryBySlug("casual-shirt"))?.catalogueUnavailable).toBe(true);
    // Shirts is retired: the slug resolves to no category at all.
    expect(await dataSource.getCategoryBySlug("shirts")).toBeNull();
  });
});

describe("New primary with a colliding name (denim-shirt-test, 2026-12-13)", () => {
  const DENIM_TEST_ID = "787aa51a-3a09-416b-9ad1-0dfc35cab5c5";
  // Live DB 2026-12-13 15:33: Fahim added a NEW primary "Denim shirt"
  // (slug denim-shirt-test, parent NULL, published) — but the website
  // showed only Shirts + Sneakers. Its name collides with the existing
  // Denim shirt type (slug denim-shirt), and the name-based
  // shirt-type check classified the new primary as that type: the
  // merge demoted it to a child of Shirts and topLevelCategories
  // filtered it out, so it appeared nowhere except its direct URL.
  const rows = [
    ...fullRows().filter((r) =>
      ["casual-shirt", "formal-shirt", "denim-shirt", "check-shirt", "sneakers"].includes(r.slug),
    ),
    row({ id: DENIM_TEST_ID, name: "Denim shirt", slug: "denim-shirt-test", parent_id: null, sort_position: 12 }),
  ];
  const merged = mergeDbCategories(storeCategories, rows, { readOk: true });
  const denimTest = merged.find((c) => c.slug === "denim-shirt-test")!;

  it("a name match alone must not make a new primary a promoted shirt type", () => {
    expect(shirtTypeKey({ slug: "denim-shirt-test", name: "Denim shirt" })).toBeNull();
    expect(isPromotedShirtCategory({ slug: "denim-shirt-test", name: "Denim shirt" })).toBe(false);
    // The staging rescue still works: a row whose slug carries no
    // identity of its own is still classified by its name.
    expect(
      shirtTypeKey({ slug: "staging-category-f7a3f419-40c8-42aa-a39c-cad87677c4c7", name: "Casual shirt" }),
    ).toBe("casual");
    expect(
      isPromotedShirtCategory({ slug: "staging-category-f7a3f419-40c8-42aa-a39c-cad87677c4c7", name: "Casual shirt" }),
    ).toBe(true);
  });

  it("the new primary stays top-level through the merge", () => {
    expect(denimTest.parentId).toBeNull();
    expect(denimTest.id).toBe(DENIM_TEST_ID);
    expect(topLevelCategories(merged).map((c) => c.slug)).toContain("denim-shirt-test");
    expect(primaryCategoryGroups(merged).map((g) => g.primary.slug)).toContain("denim-shirt-test");
    expect(categoryNavItems(merged).map((n) => n.href)).toContain("/category/denim-shirt-test");
  });

  it("it does not hijack the Denim type or any type's secondaries", () => {
    const denim = merged.find((c) => c.slug === "denim-shirt")!;
    expect(secondaryCategories(merged, denim).map((c) => c.slug)).not.toContain("denim-shirt-test");
    expect(topLevelCategories(merged).map((c) => c.slug)).toContain("denim-shirt");
  });

  it("like Sneakers, its page is Coming Soon until it lists products (design rule)", () => {
    expect(isProductListingCategory(denimTest, merged)).toBe(false);
    expect(isProductListingCategory(merged.find((c) => c.slug === "sneakers")!, merged)).toBe(false);
  });
});
