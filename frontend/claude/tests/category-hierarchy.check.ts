import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { dataSource } from "@/services/adapters";
import { storeCategories } from "../src/config/catalogue";
import {
  mergeDbCategories,
  parseCategoryRow,
  type CategoryRow,
} from "../src/lib/store-settings";
import { queryProducts } from "../src/lib/catalog-query";
import { selectableStock } from "../src/lib/product";
import {
  childCategories,
  isDuplicateShirtRow,
  isPromotedShirtCategory,
  shirtTypeKey,
  subcategoryChipGroup,
  topLevelCategories,
} from "../src/lib/category-hierarchy";
import type { Category, Product } from "../src/types";

/**
 * Category hierarchy — owner decision 2026-12-18 (supersedes the
 * 2026-11-20 Shirts-parent model): the six shirt types (Casual,
 * Formal, Denim, Solid, Print, Check) are MAIN categories, named
 * without "shirt"; Shirts as a parent is retired and hidden in
 * admin; /category/shirts redirects to /categories. Nothing is
 * deleted: the products keep their assignments, and each type page
 * lists its own products.
 */

function row(overrides: Partial<CategoryRow>): CategoryRow {
  return {
    id: "11111111-1111-4111-8111-111111111111",
    parent_id: null,
    name: "Casual",
    slug: "casual-shirt",
    published: true,
    description: "Stored casual text.",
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

function product(overrides: Partial<Product> & { id: string; slug: string }): Product {
  return {
    name: overrides.slug,
    shortDescription: "",
    description: "",
    categoryId: "cat-casual-shirt",
    brandId: "",
    price: 450,
    colors: [{ id: "standard", name: "Standard", hex: "#6B0202" }],
    sizes: ["M"],
    variants: [
      { id: `${overrides.id}-v`, sku: overrides.id, colorId: "standard", size: "M", stock: 1 },
    ],
    imagesByColor: {},
    defaultImages: [{ src: "/x.jpg", alt: overrides.slug }],
    details: [],
    badges: [],
    isNewArrival: false,
    isFeatured: false,
    isBestSeller: false,
    rating: { average: 0, count: 0 },
    createdAt: "2026-11-18T10:00:00.000Z",
    tags: [],
    status: "published",
    ...overrides,
  };
}

const CASUAL_ID = "40000000-0000-4000-8000-000000000001";
const FORMAL_ID = "40000000-0000-4000-8000-000000000002";
const CHECK_ID = "40000000-0000-4000-8000-000000000003";
const DENIM_ID = "40000000-0000-4000-8000-000000000004";
const SOLID_ID = "40000000-0000-4000-8000-000000000005";
const PRINT_ID = "40000000-0000-4000-8000-000000000006";

describe("promoted shirt type mapping", () => {
  it("matches the six shirt types by slug, and by name only for staging-generated slugs", () => {
    expect(isPromotedShirtCategory({ slug: "casual-shirt", name: "Casual" })).toBe(true);
    expect(isPromotedShirtCategory({ slug: "formal-shirt", name: "Formal" })).toBe(true);
    expect(isPromotedShirtCategory({ slug: "denim-shirt", name: "Denim" })).toBe(true);
    expect(isPromotedShirtCategory({ slug: "solid-shirt", name: "Solid" })).toBe(true);
    expect(isPromotedShirtCategory({ slug: "print-shirt", name: "Print" })).toBe(true);
    expect(isPromotedShirtCategory({ slug: "check-shirt", name: "Check" })).toBe(true);
    expect(shirtTypeKey({ slug: "denim-shirt", name: "Denim" })).toBe("denim");
    expect(shirtTypeKey({ slug: "solid-shirt", name: "Solid" })).toBe("solid");
    expect(shirtTypeKey({ slug: "print-shirt", name: "Print" })).toBe("print");
    // Name fallback is only for rows whose slug carries no identity
    // (staging-generated slugs): a real slug wins over the name, so
    // a new primary that merely shares a canonical type's name
    // (live 2026-12-13: "Denim shirt", slug denim-shirt-test) is
    // NOT a promoted shirt type.
    expect(isPromotedShirtCategory({ slug: "something-else", name: "Formal" })).toBe(false);
    expect(isPromotedShirtCategory({ slug: "denim-shirt-test", name: "Denim shirt" })).toBe(false);
    expect(isPromotedShirtCategory({ slug: "hoodies", name: "Hoodies" })).toBe(false);
    expect(isPromotedShirtCategory({ slug: "shirts", name: "Shirts" })).toBe(false);
  });

  it("canonicalizes messy staging rows to the same shirt type (plural + mis-slugged)", () => {
    // Real staging rows (published_categories(), 2026-11-20): a
    // "Formal shirts" duplicate (slug formal-shirts) and a "Casual
    // shirt" row whose slug is "staging-category-f7a3f419-…".
    expect(shirtTypeKey({ slug: "formal-shirts", name: "Formal shirts" })).toBe("formal");
    // A real (non-staging) slug wins over the name — see the test
    // above. Only a staging-generated slug falls back to the name.
    expect(shirtTypeKey({ slug: "something-else", name: "Formal shirts" })).toBeNull();
    expect(shirtTypeKey({ slug: "staging-category-f7a3f419-40c8-42aa-a39c-cad87677c4c7", name: "Casual shirt" })).toBe("casual");
    expect(shirtTypeKey({ slug: "check-shirt", name: "Check" })).toBe("check");
    expect(shirtTypeKey({ slug: "hoodies", name: "Hoodies" })).toBe(null);
    expect(shirtTypeKey({ slug: "shirts", name: "Shirts" })).toBe(null);
    expect(isPromotedShirtCategory({ slug: "formal-shirts", name: "Formal shirts" })).toBe(true);
  });

  it("flags duplicate rows for a type — same key, non-canonical slug — so they never tile", () => {
    expect(isDuplicateShirtRow({ slug: "formal-shirts", name: "Formal shirts" })).toBe(true);
    expect(isDuplicateShirtRow({ slug: "staging-category-f7a3f419-40c8-42aa-a39c-cad87677c4c7", name: "Casual shirt" })).toBe(true);
    expect(isDuplicateShirtRow({ slug: "formal-shirt", name: "Formal" })).toBe(false);
    expect(isDuplicateShirtRow({ slug: "casual-shirt", name: "Casual" })).toBe(false);
    // A real slug of its own is no duplicate, even with a colliding name.
    expect(isDuplicateShirtRow({ slug: "denim-shirt-test", name: "Denim shirt" })).toBe(false);
    expect(isDuplicateShirtRow({ slug: "hoodies", name: "Hoodies" })).toBe(false);
  });

  it("promotes the six types to top-level tiles — no Shirts tile any more", () => {
    const merged = mergeDbCategories(storeCategories, [
      row({ id: CASUAL_ID, name: "Casual", slug: "casual-shirt", sort_position: 1 }),
      row({ id: FORMAL_ID, name: "Formal", slug: "formal-shirt", sort_position: 2 }),
      row({ id: CHECK_ID, name: "Check", slug: "check-shirt", sort_position: 3 }),
    ]);
    // The six types ARE primary slugs now, so the DB owns the
    // taxonomy and the static rows with no DB row are dropped.
    expect(topLevelCategories(merged).map((c) => c.slug)).toEqual([
      "casual-shirt",
      "formal-shirt",
      "check-shirt",
    ]);
    expect(merged.map((c) => c.slug)).not.toContain("shirts");
  });

  it("a stray parent_id never demotes a promoted type to a child tile", () => {
    const merged = mergeDbCategories(storeCategories, [
      row({ id: CASUAL_ID, parent_id: "80000000-0000-4000-8000-000000000004", name: "Casual", slug: "casual-shirt", sort_position: 1 }),
      row({ id: FORMAL_ID, parent_id: "80000000-0000-4000-8000-000000000004", name: "Formal", slug: "formal-shirt", sort_position: 2 }),
      row({ id: CHECK_ID, parent_id: "80000000-0000-4000-8000-000000000004", name: "Check", slug: "check-shirt", sort_position: 3 }),
    ]);
    expect(merged.find((c) => c.slug === "casual-shirt")?.parentId).toBeNull();
    expect(merged.find((c) => c.slug === "formal-shirt")?.parentId).toBeNull();
    expect(topLevelCategories(merged).map((c) => c.slug)).toEqual([
      "casual-shirt",
      "formal-shirt",
      "check-shirt",
    ]);
  });
});

describe("type pages list their own products", () => {
  const FORMAL_SHIRTS_ID = "22566784-0723-4cef-8e1e-7007084306d9";
  const categories: Category[] = [
    category({ id: CASUAL_ID, slug: "casual-shirt", name: "Casual" }),
    category({ id: FORMAL_ID, slug: "formal-shirt", name: "Formal" }),
    category({ id: DENIM_ID, slug: "denim-shirt", name: "Denim" }),
    category({ id: SOLID_ID, slug: "solid-shirt", name: "Solid" }),
    category({ id: PRINT_ID, slug: "print-shirt", name: "Print" }),
    category({ id: CHECK_ID, slug: "check-shirt", name: "Check" }),
    category({ id: FORMAL_SHIRTS_ID, slug: "formal-shirts", name: "Formal shirts" }),
    category({ id: "cat-pants", slug: "pants", name: "Pants" }),
  ];
  const products = [
    product({ id: "p-casual", slug: "casual-1", categoryId: CASUAL_ID }),
    product({ id: "p-formal", slug: "formal-1", categoryId: FORMAL_ID }),
    product({ id: "p-check", slug: "check-1", categoryId: CHECK_ID }),
    product({ id: "p-unknown", slug: "unknown-1", categoryId: "99999999-9999-4999-8999-999999999999" }),
  ];

  it("lists only its own products under a type page", () => {
    const casual = queryProducts(products, categories, [], { categorySlugs: ["casual-shirt"] });
    expect(casual.items.map((p) => p.slug)).toEqual(["casual-1"]);
    const formal = queryProducts(products, categories, [], { categorySlugs: ["formal-shirt"] });
    expect(formal.items.map((p) => p.slug)).toEqual(["formal-1"]);
    expect(queryProducts(products, categories, [], { categorySlugs: ["solid-shirt"] }).total).toBe(0);
  });

  it("lists a product under its secondary category page", () => {
    const secondary = [
      product({ id: "p-sec", slug: "sec-1", categoryId: "cat-shirts", secondaryCategoryId: CHECK_ID }),
    ];
    expect(queryProducts(secondary, categories, [], { categorySlugs: ["check-shirt"] }).total).toBe(1);
    expect(queryProducts(secondary, categories, [], { categorySlugs: ["casual-shirt"] }).total).toBe(0);
  });

  it("lists a product assigned to a duplicate row under its canonical type page", () => {
    const duplicate = [
      product({ id: "p-dup", slug: "dup-1", categoryId: FORMAL_SHIRTS_ID }),
    ];
    expect(queryProducts(duplicate, categories, [], { categorySlugs: ["formal-shirt"] }).total).toBe(1);
    expect(queryProducts(duplicate, categories, [], { categorySlugs: ["casual-shirt"] }).total).toBe(0);
  });

  it("an unassigned product lists on no type page", () => {
    const unknown = products.filter((p) => p.slug === "unknown-1");
    expect(queryProducts(unknown, categories, [], { categorySlugs: ["casual-shirt"] }).total).toBe(0);
    expect(queryProducts(unknown, categories, [], { categorySlugs: ["formal-shirt"] }).total).toBe(0);
    expect(queryProducts(unknown, categories, [], { categorySlugs: ["pants"] }).total).toBe(0);
    // …but it still shows on /shop (no category filter).
    expect(queryProducts(unknown, categories, [], {}).total).toBe(1);
  });

  it("never lists shirt products under a non-shirt category", () => {
    expect(queryProducts(products, categories, [], { categorySlugs: ["pants"] }).total).toBe(0);
  });
});

describe("tiles without DB rows (Preview 2026-11-21 regression)", () => {
  it("shows all six promoted types as top-level tiles even when the anon categories read returns nothing", () => {
    // Before the fix the four types existed only as DB rows, so a
    // silent read/parse failure dropped all four chips at once while
    // /category/shirts still listed 20 products. The six types are
    // static config now, so a failed read keeps the tiles.
    const merged = mergeDbCategories(storeCategories, []);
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
    expect(topLevelCategories(merged).map((c) => c.name)).toEqual([
      "Casual",
      "Formal",
      "Denim",
      "Solid",
      "Print",
      "Check",
      "Pants",
      "Sneakers",
      "Belt",
      "Wallet",
      "Watches",
    ]);
  });

  it("keeps the DB uuid as id for a promoted type row, so its products still match", () => {
    const merged = mergeDbCategories(storeCategories, [
      row({ id: CASUAL_ID, name: "Casual", slug: "casual-shirt", sort_position: 1 }),
      row({ id: FORMAL_ID, name: "Formal", slug: "formal-shirt", sort_position: 2 }),
      row({ id: CHECK_ID, name: "Check", slug: "check-shirt", sort_position: 3 }),
    ]);
    expect(merged.find((c) => c.slug === "casual-shirt")?.id).toBe(CASUAL_ID);
    expect(merged.find((c) => c.slug === "formal-shirt")?.id).toBe(FORMAL_ID);
    expect(merged.find((c) => c.slug === "check-shirt")?.id).toBe(CHECK_ID);
    const casualProduct = product({
      id: "p-casual-db",
      slug: "casual-db-1",
      categoryId: CASUAL_ID,
    });
    const listed = queryProducts([casualProduct], merged, [], {
      categorySlugs: ["casual-shirt"],
    });
    expect(listed.items.map((p) => p.slug)).toEqual(["casual-db-1"]);
    expect(
      listed.facets.categories.find((c) => c.slug === "casual-shirt")?.count,
    ).toBe(1);
  });

  it("does not drop a category row for a null description or null sort_position", () => {
    expect(
      parseCategoryRow({
        id: CASUAL_ID,
        parent_id: null,
        name: "Casual",
        slug: "casual-shirt",
        published: true,
        description: null,
        image_storage_path: null,
        banner_storage_path: null,
        seo_title: null,
        seo_description: null,
        sort_position: null,
      }),
    ).toMatchObject({ slug: "casual-shirt", description: "", sort_position: 0 });
  });

  it("treats an all-zero-stock product as sold out (the maroon badge condition)", () => {
    const soldOut = product({
      id: "p-soldout",
      slug: "sold-out-1",
      variants: [
        { id: "p-soldout-v", sku: "p-soldout", colorId: "standard", size: "M", stock: 0 },
      ],
    });
    expect(selectableStock(soldOut)).toBe(0);
    expect(selectableStock(product({ id: "p-instock", slug: "in-stock-1" }))).toBe(1);
  });
});

describe("review mode (Preview) uses the DB-merged categories — round-2 regression", () => {
  // Preview 2026-11-21, deployment 4PTUtkqv9: chips showed (0) and every
  // type page was "Coming Soon". Root cause, proven from the
  // live Preview HTML: vercel.json sets CLAUDE_DESIGN_PREVIEW=1, so
  // reviewInventoryEnabled() was true on Preview and the adapter
  // returned a static category list (only Shirts available, static ids
  // cat-casual-shirt…) while admin products carry DB UUIDs — zero
  // matches, zero counts. The adapter now uses the DB-merged list in
  // review mode too (see owner-catalogue.ts). These tests stub the
  // staging-shaped reads in preview env and assert the adapter level,
  // not just queryProducts().
  const adminRow = {
    id: "30000000-0000-4000-8000-000000000001",
    slug: "casual-admin-1",
    name: "Casual admin shirt",
    description: "A thrift shirt.",
    category_id: CASUAL_ID,
    highlights: [],
    tags: [],
    badges: [],
    created_at: "2026-11-19T00:00:00Z",
    published_at: "2026-11-19T00:00:00Z",
    youtube_video_id: null,
    seo_title: null,
    seo_description: null,
    meta_keywords: null,
    variants: [{ id: "50000000-0000-4000-8000-000000000001", size: "M", color: "Navy", price_minor: 45000, sale_price_minor: null, available: 1 }],
    media: [{ path: "60000000-0000-4000-8000-000000000001/70000000-0000-4000-8000-000000000001.jpg", alt: "Casual admin shirt" }],
  };
  const dbRows = [
    row({ id: CASUAL_ID, name: "Casual", slug: "casual-shirt", sort_position: 1 }),
    row({ id: FORMAL_ID, name: "Formal", slug: "formal-shirt", sort_position: 2 }),
    row({ id: CHECK_ID, name: "Check", slug: "check-shirt", sort_position: 3 }),
    // Hide fix 2026-12-13: a successful categories read is now
    // authoritative, so a primary with no published row is dropped
    // from the shop — Pants/Sneakers must be PRESENT rows here for
    // the "keeps non-shirts coming soon" assertion to mean anything.
    row({ id: "90000000-0000-4000-8000-000000000001", name: "Pants", slug: "pants", sort_position: 4 }),
    row({ id: "90000000-0000-4000-8000-000000000002", name: "Sneakers", slug: "sneakers", sort_position: 5 }),
  ];
  function feeds(categoryRows: unknown[], admin: unknown[]) {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        if (url.includes("/rest/v1/categories"))
          return new Response(JSON.stringify(categoryRows), { status: 200 });
        if (url.includes("/rpc/published_admin_catalogue"))
          return new Response(JSON.stringify(admin), { status: 200 });
        return new Response(JSON.stringify([]), { status: 200 });
      }),
    );
  }
  beforeEach(() => {
    vi.stubEnv("VERCEL_ENV", "preview");
    vi.stubEnv("CLAUDE_DESIGN_PREVIEW", "1");
    vi.stubEnv("SUPABASE_URL", "https://jwccyndyaamodxjtjtfo.supabase.co");
    vi.stubEnv("SUPABASE_PUBLISHABLE_KEY", "sb_publishable_isolated_unit_fixture");
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it("lists a DB-assigned product under its type page with a real count, and keeps non-shirts coming soon", async () => {
    feeds(dbRows, [adminRow]);
    expect((await dataSource.getCategoryBySlug("casual-shirt"))?.available).toBe(true);
    expect((await dataSource.getCategoryBySlug("pants"))?.available).toBe(false);
    expect((await dataSource.getCategoryBySlug("sneakers"))?.available).toBe(false);
    const casual = await dataSource.getProducts({ categorySlugs: ["casual-shirt"] });
    expect(casual.items.map((p) => p.slug)).toEqual(["casual-admin-1"]);
    expect(casual.facets.categories.find((c) => c.slug === "casual-shirt")?.count).toBe(1);
    // Shirts is retired: the slug resolves to no category at all.
    expect(await dataSource.getCategoryBySlug("shirts")).toBeNull();
  });

  it("keeps type pages available (honestly empty) when the categories read fails", async () => {
    // Hide fix 2026-12-13: a SUCCESSFUL empty read now means nothing
    // is published (the static fallback is gone), so this resilience
    // case is a FAILED read — the categories request rejects while
    // the admin feed still serves, and the static list keeps the
    // type pages available.
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        if (url.includes("/rest/v1/categories"))
          throw new Error("offline");
        if (url.includes("/rpc/published_admin_catalogue"))
          return new Response(JSON.stringify([adminRow]), { status: 200 });
        return new Response(JSON.stringify([]), { status: 200 });
      }),
    );
    expect((await dataSource.getCategoryBySlug("casual-shirt"))?.available).toBe(true);
    expect((await dataSource.getProducts({ categorySlugs: ["casual-shirt"] })).total).toBe(0);
  });
});

describe("review mode with real staging rows (plural + mis-slugged)", () => {
  // The two real staging products are NOT assigned to the three
  // proper type rows: TEST Shirt → "Formal shirts" (plural
  // duplicate, 22566784-…) and the lifecycle shirt → a "Casual
  // shirt" row whose slug is "staging-category-f7a3f419-…". By raw
  // id they match no type, so their type pages would stay empty
  // even after the review-mode fix. The canonical type key
  // (shirtTypeKey) maps both rows to their shirt type, so they
  // list and count under Formal / Casual.
  const FORMAL_SHIRTS_ID = "22566784-0723-4cef-8e1e-7007084306d9";
  const CASUAL_STAGING_ID = "f7a3f419-40c8-42aa-a39c-cad87677c4c7";
  const CHECK_ID_REAL = "83e0f4a6-7f24-4cc2-adab-f067a0427f7a";
  const stagingRows = [
    {
      id: FORMAL_SHIRTS_ID,
      parent_id: null,
      name: "Formal shirts",
      slug: "formal-shirts",
      published: true,
      description: "",
      image_storage_path: null,
      banner_storage_path: null,
      seo_title: null,
      seo_description: null,
      sort_position: 1,
    },
    {
      id: CASUAL_STAGING_ID,
      parent_id: null,
      name: "Casual shirt",
      slug: "staging-category-f7a3f419-40c8-42aa-a39c-cad87677c4c7",
      published: true,
      description: "",
      image_storage_path: null,
      banner_storage_path: null,
      seo_title: null,
      seo_description: null,
      sort_position: 2,
    },
    {
      id: CHECK_ID_REAL,
      parent_id: null,
      name: "check shirt",
      slug: "check-shirt",
      published: true,
      description: "",
      image_storage_path: null,
      banner_storage_path: null,
      seo_title: null,
      seo_description: null,
      sort_position: 3,
    },
    // Hide fix 2026-12-13: a successful categories read is now
    // authoritative, so the canonical slugs need proper DB rows too
    // (real staging has both the proper rows and the messy ones —
    // the messy rows are what the products are assigned to, and the
    // canonical-key fallback still resolves them).
    {
      id: CASUAL_ID,
      parent_id: null,
      name: "Casual shirt",
      slug: "casual-shirt",
      published: true,
      description: "",
      image_storage_path: null,
      banner_storage_path: null,
      seo_title: null,
      seo_description: null,
      sort_position: 4,
    },
    {
      id: FORMAL_ID,
      parent_id: null,
      name: "Formal shirt",
      slug: "formal-shirt",
      published: true,
      description: "",
      image_storage_path: null,
      banner_storage_path: null,
      seo_title: null,
      seo_description: null,
      sort_position: 5,
    },
  ];
  function stagingAdmin(id: string, slug: string, categoryId: string) {
    return {
      id,
      slug,
      name: slug,
      description: "A thrift shirt.",
      category_id: categoryId,
      highlights: [],
      tags: [],
      badges: [],
      created_at: "2026-11-19T00:00:00Z",
      published_at: "2026-11-19T00:00:00Z",
      youtube_video_id: null,
      seo_title: null,
      seo_description: null,
      meta_keywords: null,
      variants: [{ id: `50000000-0000-4000-8000-0000000000${id.slice(-2)}`, size: "M", color: "Navy", price_minor: 45000, sale_price_minor: null, available: 1 }],
      media: [{ path: "60000000-0000-4000-8000-000000000001/70000000-0000-4000-8000-000000000001.jpg", alt: slug }],
    };
  }
  const stagingAdminRows = [
    stagingAdmin("30000000-0000-4000-8000-000000000011", "formal-shirts-product", FORMAL_SHIRTS_ID),
    stagingAdmin("30000000-0000-4000-8000-000000000012", "casual-staging-product", CASUAL_STAGING_ID),
  ];
  beforeEach(() => {
    vi.stubEnv("VERCEL_ENV", "preview");
    vi.stubEnv("CLAUDE_DESIGN_PREVIEW", "1");
    vi.stubEnv("SUPABASE_URL", "https://jwccyndyaamodxjtjtfo.supabase.co");
    vi.stubEnv("SUPABASE_PUBLISHABLE_KEY", "sb_publishable_isolated_unit_fixture");
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        if (url.includes("/rest/v1/categories"))
          return new Response(JSON.stringify(stagingRows), { status: 200 });
        if (url.includes("/rpc/published_admin_catalogue"))
          return new Response(JSON.stringify(stagingAdminRows), { status: 200 });
        return new Response(JSON.stringify([]), { status: 200 });
      }),
    );
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it("lists mis-assigned staging products under their proper type page with real counts", async () => {
    expect((await dataSource.getCategoryBySlug("formal-shirt"))?.available).toBe(true);
    expect((await dataSource.getCategoryBySlug("casual-shirt"))?.available).toBe(true);
    const formal = await dataSource.getProducts({ categorySlugs: ["formal-shirt"] });
    expect(formal.items.map((p) => p.slug)).toEqual(["formal-shirts-product"]);
    expect(formal.facets.categories.find((c) => c.slug === "formal-shirt")?.count).toBe(1);
    const casual = await dataSource.getProducts({ categorySlugs: ["casual-shirt"] });
    expect(casual.items.map((p) => p.slug)).toEqual(["casual-staging-product"]);
    expect(casual.facets.categories.find((c) => c.slug === "casual-shirt")?.count).toBe(1);
    // Neither messy row leaks out as a top-level tile.
    const top = topLevelCategories(await dataSource.getCategories()).map((c) => c.slug);
    expect(top).not.toContain("formal-shirts");
    expect(top).not.toContain("staging-category-f7a3f419-40c8-42aa-a39c-cad87677c4c7");
  });
});

describe("duplicate shirt rows never tile (Preview 2026-11-21, deployment BE9vxDT4)", () => {
  // /category/shirts used to show 6 chips — All Shirts (20), Casual
  // shirt (1), Formal shirt (1), Formal shirts (1), check shirt
  // (0), Casual shirt (1) again — because the chip list was built
  // from the merged rows, and the merged list carries both the
  // static rows and the messy DB rows. The Casual chip even linked
  // to the garbage slug "staging-category-f7a3f419-…". The six
  // promoted types are top-level tiles now, and a duplicate row is
  // never a tile of its own — only the canonical row tiles for a
  // type. Their products still reach the canonical type page
  // through the key fallback (see the staging tests above).
  const FORMAL_SHIRTS_ID = "22566784-0723-4cef-8e1e-7007084306d9";
  const CASUAL_STAGING_ID = "f7a3f419-40c8-42aa-a39c-cad87677c4c7";
  const CHECK_ID_REAL = "83e0f4a6-7f24-4cc2-adab-f067a0427f7a";
  const messyRows = [
    row({ id: FORMAL_SHIRTS_ID, name: "Formal shirts", slug: "formal-shirts", description: "", sort_position: 1 }),
    row({ id: CASUAL_STAGING_ID, name: "Casual shirt", slug: "staging-category-f7a3f419-40c8-42aa-a39c-cad87677c4c7", description: "", sort_position: 2 }),
    row({ id: CHECK_ID_REAL, name: "check shirt", slug: "check-shirt", description: "", sort_position: 3 }),
  ];
  const merged = mergeDbCategories(storeCategories, messyRows);

  it("shows only the canonical row as a tile — no duplicate tile, no garbage slug", () => {
    // The gate is on (check-shirt is a primary slug), so the merged
    // list is exactly the three rows; the two duplicates are not
    // top-level tiles.
    expect(topLevelCategories(merged).map((c) => c.slug)).toEqual(["check-shirt"]);
    expect(topLevelCategories(merged).map((c) => c.slug)).not.toContain("formal-shirts");
    expect(topLevelCategories(merged).map((c) => c.slug)).not.toContain("staging-category-f7a3f419-40c8-42aa-a39c-cad87677c4c7");
  });

  it("gives each type the canonical listing description, never 'Coming soon.'", () => {
    expect(merged.find((c) => c.slug === "formal-shirts")?.description).toBe(
      "Formal shirts for work and occasions.",
    );
    expect(
      merged.find((c) => c.slug === "staging-category-f7a3f419-40c8-42aa-a39c-cad87677c4c7")?.description,
    ).toBe("Everyday casual shirts.");
    expect(merged.find((c) => c.slug === "check-shirt")?.description).toBe("Check-pattern shirts.");
  });

  it("keeps 'Coming soon.' for a genuinely future category with a blank stored description", () => {
    const withPants = mergeDbCategories(storeCategories, [
      row({ id: "70000000-0000-4000-8000-000000000001", name: "Pants", slug: "pants", description: "", sort_position: 1 }),
    ]);
    expect(withPants.find((c) => c.slug === "pants")?.description).toBe("Coming soon.");
  });

  it("counts each canonical type once — the type-page total is the count, not the facet sum", () => {
    // The describe-level merged has no proper formal/casual rows,
    // so the page queries below need them present to resolve.
    const withProper = mergeDbCategories(storeCategories, [
      row({ id: FORMAL_ID, name: "Formal", slug: "formal-shirt", description: "", sort_position: 1 }),
      row({ id: FORMAL_SHIRTS_ID, name: "Formal shirts", slug: "formal-shirts", description: "", sort_position: 2 }),
      row({ id: CASUAL_ID, name: "Casual", slug: "casual-shirt", description: "", sort_position: 3 }),
      row({ id: CASUAL_STAGING_ID, name: "Casual shirt", slug: "staging-category-f7a3f419-40c8-42aa-a39c-cad87677c4c7", description: "", sort_position: 4 }),
      row({ id: CHECK_ID_REAL, name: "check shirt", slug: "check-shirt", description: "", sort_position: 5 }),
    ]);
    const products = [
      product({ id: "p-formal-staging", slug: "formal-staging-1", categoryId: FORMAL_SHIRTS_ID }),
      product({ id: "p-casual-staging", slug: "casual-staging-1", categoryId: CASUAL_STAGING_ID }),
    ];
    expect(queryProducts(products, withProper, [], { categorySlugs: ["formal-shirt"] }).total).toBe(1);
    expect(queryProducts(products, withProper, [], { categorySlugs: ["casual-shirt"] }).total).toBe(1);
    expect(queryProducts(products, withProper, [], { categorySlugs: ["check-shirt"] }).total).toBe(0);
    // Facets alone would double-count Formal (1 under formal-shirt
    // AND 1 under formal-shirts) — that is why a page count must
    // come from the type-page query, never a facet sum.
    const formal = queryProducts(products, withProper, [], { categorySlugs: ["formal-shirt"] });
    expect(formal.facets.categories.find((c) => c.slug === "formal-shirt")?.count).toBe(1);
    expect(formal.facets.categories.find((c) => c.slug === "formal-shirts")?.count).toBe(1);
  });
});

describe("client feedback 2026-11-24 items 3 + 4: secondaries never top-level, DB owns the taxonomy", () => {
  const SNEAKERS_ID = "80000000-0000-4000-8000-000000000001";
  const WHITE_ID = "80000000-0000-4000-8000-000000000002";
  const BLACK_ID = "80000000-0000-4000-8000-000000000003";
  const STRAY_PARENT_ID = "80000000-0000-4000-8000-000000000004";

  it("item 3: a child category with a real parent never leaks out as a top-level tile", () => {
    const merged = mergeDbCategories(storeCategories, [
      row({ id: SNEAKERS_ID, name: "Sneakers", slug: "sneakers", description: "", sort_position: 1 }),
      row({ id: WHITE_ID, parent_id: SNEAKERS_ID, name: "White Sneakers", slug: "white-sneakers", description: "", sort_position: 1 }),
      row({ id: BLACK_ID, parent_id: SNEAKERS_ID, name: "Black Sneakers", slug: "black-sneakers", description: "", sort_position: 2 }),
    ]);
    const top = topLevelCategories(merged).map((c) => c.slug);
    expect(top).not.toContain("white-sneakers");
    expect(top).not.toContain("black-sneakers");
    expect(top).toEqual(["sneakers"]);
    // Hide/visible fix 2026-12-13: the merge translates a child's
    // parent_id from the parent's DB uuid to the parent's MERGED id
    // (primaries keep their static id), so children are found via
    // the merged primary id — secondary lists, nav and chips all
    // look children up that way.
    expect(childCategories(merged, "cat-sneakers").map((c) => c.slug)).toEqual([
      "white-sneakers",
      "black-sneakers",
    ]);
  });

  it("item 4: once the DB returns primary rows, a static category with no DB row is dropped (admin delete really removes the tile)", () => {
    // Five primaries published — Watches has no DB row, so its
    // static tile must NOT come back.
    const five = mergeDbCategories(storeCategories, [
      row({ id: CASUAL_ID, name: "Casual", slug: "casual-shirt", description: "", sort_position: 1 }),
      row({ id: "80000000-0000-4000-8000-000000000005", name: "Pants", slug: "pants", description: "", sort_position: 2 }),
      row({ id: SNEAKERS_ID, name: "Sneakers", slug: "sneakers", description: "", sort_position: 3 }),
      row({ id: "80000000-0000-4000-8000-000000000006", name: "Belt", slug: "belts", description: "", sort_position: 4 }),
      row({ id: "80000000-0000-4000-8000-000000000007", name: "Wallet", slug: "wallets", description: "", sort_position: 5 }),
    ]);
    expect(five.map((c) => c.slug).sort()).toEqual([
      "belts",
      "casual-shirt",
      "pants",
      "sneakers",
      "wallets",
    ]);
    expect(five.find((c) => c.slug === "watches")).toBeUndefined();
  });

  it("item 4: with only the three type rows published, the merged list is exactly those three", () => {
    // The six types ARE primary slugs now, so the DB owns the
    // taxonomy as soon as any of them is published — the static
    // fallback fills gaps only on a FAILED read.
    const merged = mergeDbCategories(storeCategories, [
      row({ id: CASUAL_ID, name: "Casual", slug: "casual-shirt", sort_position: 1 }),
      row({ id: FORMAL_ID, name: "Formal", slug: "formal-shirt", sort_position: 2 }),
      row({ id: CHECK_ID, name: "Check", slug: "check-shirt", sort_position: 3 }),
    ]);
    expect(topLevelCategories(merged).map((c) => c.slug)).toEqual([
      "casual-shirt",
      "formal-shirt",
      "check-shirt",
    ]);
  });

  it("item 4: a stray parent_id on a promoted type never demotes it", () => {
    // Live QA 2026-12-04: the pants row carried a parent, so Pants
    // vanished from nav/home while /category/pants still worked.
    // Canonical primaries are top-level by definition.
    const merged = mergeDbCategories(storeCategories, [
      row({ id: CASUAL_ID, parent_id: STRAY_PARENT_ID, name: "Casual", slug: "casual-shirt", sort_position: 1 }),
      row({ id: FORMAL_ID, parent_id: STRAY_PARENT_ID, name: "Formal", slug: "formal-shirt", sort_position: 2 }),
      row({ id: CHECK_ID, parent_id: STRAY_PARENT_ID, name: "Check", slug: "check-shirt", sort_position: 3 }),
    ]);
    expect(merged.map((c) => c.slug).sort()).toEqual([
      "casual-shirt",
      "check-shirt",
      "formal-shirt",
    ]);
    expect(merged.every((c) => c.parentId === null)).toBe(true);
  });

  it("item 3: generic sub-category chip group — any primary shows its children, a child page shows parent + siblings; a promoted type has no chips", () => {
    const cats: Category[] = [
      category({ id: CASUAL_ID, slug: "casual-shirt", name: "Casual" }),
      category({ id: SNEAKERS_ID, slug: "sneakers", name: "Sneakers" }),
      category({ id: WHITE_ID, slug: "white-sneakers", name: "White Sneakers", parentId: SNEAKERS_ID }),
      category({ id: BLACK_ID, slug: "black-sneakers", name: "Black Sneakers", parentId: SNEAKERS_ID }),
      category({ id: "cat-pants", slug: "pants", name: "Pants" }),
    ];
    const sneakers = cats.find((c) => c.slug === "sneakers")!;
    const sneakersGroup = subcategoryChipGroup(sneakers, cats);
    expect(sneakersGroup?.parent.slug).toBe("sneakers");
    expect(sneakersGroup?.items.map((c) => c.slug)).toEqual(["white-sneakers", "black-sneakers"]);
    const white = cats.find((c) => c.slug === "white-sneakers")!;
    const whiteGroup = subcategoryChipGroup(white, cats);
    expect(whiteGroup?.parent.slug).toBe("sneakers");
    expect(whiteGroup?.items.map((c) => c.slug)).toEqual(["white-sneakers", "black-sneakers"]);
    const casual = cats.find((c) => c.slug === "casual-shirt")!;
    // A promoted type is a primary with no secondaries: no chips.
    expect(subcategoryChipGroup(casual, cats)).toBeNull();
    const pants = cats.find((c) => c.slug === "pants")!;
    expect(subcategoryChipGroup(pants, cats)).toBeNull();
  });
});

describe("primary/secondary navigation (owner request 2026-12-04)", () => {
  const cats: Category[] = [
    category({ id: CASUAL_ID, slug: "casual-shirt", name: "Casual" }),
    category({ id: "sneakers-id", slug: "sneakers", name: "Sneakers" }),
    category({ id: "wallet-id", slug: "wallets", name: "Wallet" }),
    category({ id: "denim-pants-id", slug: "denim-pants", name: "denim pants", parentId: "wallet-id" }),
    category({ id: "watches-id", slug: "watches", name: "Watches" }),
    // Legacy third level: child of a secondary. Never displayed.
    category({ id: "legacy-id", slug: "test-subject", name: "test subject", parentId: "denim-pants-id" }),
    category({ id: "legacy2-id", slug: "deep", name: "Deep", parentId: "denim-pants-id" }),
  ];

  it("every primary appears with its secondaries; no third level anywhere", async () => {
    const { primaryCategoryGroups, categoryNavItems, twoLevelCategories, secondaryCategories } =
      await import("../src/lib/category-hierarchy");
    const groups = primaryCategoryGroups(cats);
    expect(groups.map((g) => g.primary.slug)).toEqual([
      "casual-shirt",
      "sneakers",
      "wallets",
      "watches",
    ]);
    expect(groups[0]?.secondaries).toEqual([]);
    expect(groups[1]?.secondaries).toEqual([]);
    expect(groups[2]?.secondaries.map((s) => s.name)).toEqual(["denim pants"]);
    // Legacy third-level rows are excluded from the shown set.
    expect(twoLevelCategories(cats).map((c) => c.slug)).not.toContain("test-subject");
    expect(twoLevelCategories(cats).map((c) => c.slug)).not.toContain("deep");
    // A secondary has no secondaries of its own.
    const denimPants = cats.find((c) => c.slug === "denim-pants")!;
    expect(secondaryCategories(cats, denimPants)).toEqual([]);
    // Nav: primaries are items, secondaries are hover/tap children.
    // isCategory flags them for the hamburger "Category" grouping.
    const nav = categoryNavItems(cats);
    expect(nav.map((n) => n.label)).toEqual(["Casual", "Sneakers", "Wallet", "Watches"]);
    expect(nav.every((n) => n.isCategory)).toBe(true);
    expect(nav[0]?.children).toBeUndefined();
    expect(nav[1]?.children).toBeUndefined();
    expect(nav[2]?.children?.map((c) => c.label)).toEqual(["denim pants"]);
    expect(JSON.stringify(nav)).not.toContain("test subject");
  });

  it("chip group: primary shows secondaries, secondary shows siblings, legacy gets none", () => {
    const wallet = cats.find((c) => c.slug === "wallets")!;
    expect(subcategoryChipGroup(wallet, cats)?.items.map((c) => c.slug)).toEqual([
      "denim-pants",
    ]);
    const denim = cats.find((c) => c.slug === "denim-pants")!;
    const denimGroup = subcategoryChipGroup(denim, cats);
    expect(denimGroup?.parent.slug).toBe("wallets");
    expect(denimGroup?.items.map((c) => c.slug)).toEqual(["denim-pants"]);
    const legacy = cats.find((c) => c.slug === "test-subject")!;
    expect(subcategoryChipGroup(legacy, cats)).toBeNull();
  });
});

describe("category navigation UI wiring (2026-12-04)", () => {
  it("no tile hover overlay; tile links to the primary page with photo fallback", async () => {
    const { readFileSync } = await import("node:fs");
    const css = readFileSync(
      new URL("../src/components/home/HomeBrowse.module.css", import.meta.url),
      "utf8",
    );
    // Owner removed the Shop by Categories hover overlay 2026-12-04.
    expect(css).not.toContain(".secondaries");
    expect(css).not.toContain(".secondaryLink");
    expect(css).not.toContain("focus-within");
    const browse = readFileSync(
      new URL("../src/components/home/HomeBrowse.tsx", import.meta.url),
      "utf8",
    );
    expect(browse).not.toContain("secondaries.map");
    expect(browse).not.toContain("styles.secondaries");
    expect(browse).toContain("/category/${category.slug}");
    expect(browse).toContain("/images/categories/shirts.svg");
  });

  it("hamburger: Category item holds primaries, each expands; no sub option in admin form", async () => {
    const { readFileSync } = await import("node:fs");
    const menu = readFileSync(
      new URL("../src/components/layout/MobileMenu.tsx", import.meta.url),
      "utf8",
    );
    expect(menu).toContain("aria-expanded");
    // Primaries collapse into one "Category" entry (after Home).
    expect(menu).toContain("item.isCategory");
    expect(menu).toContain("Category");
    expect(menu).toContain("categories.map");
    // Light horizontal dividers between hamburger items (owner 2026-12-04):
    // top-level rows and nested primary rows.
    expect(menu).toContain("border-b border-line/70");
    expect(menu).toContain("border-b border-line/60 last:border-0");
    const form = readFileSync(
      new URL("../src/components/admin/catalog/category-form.tsx", import.meta.url),
      "utf8",
    );
    expect(form).not.toContain('value: "sub"');
    expect(form).not.toContain("3 levels");
    const page = readFileSync(
      new URL("../src/app/(store)/category/[slug]/page.tsx", import.meta.url),
      "utf8",
    );
    // Coming Soon branch still lists secondary chips (from the
    // once-fetched category list).
    expect(page).toContain("subcategoryChipGroup(category, allCategories)");
  });
});

describe("/category/shirts redirects to /categories (owner decision 2026-12-18)", () => {
  it("the category page redirects a hidden Shirts slug instead of 404ing it", async () => {
    const { readFileSync } = await import("node:fs");
    const page = readFileSync(
      new URL("../src/app/(store)/category/[slug]/page.tsx", import.meta.url),
      "utf8",
    );
    expect(page).toContain('if (slug === "shirts" && !category) redirect("/categories")');
    expect(page).toContain('import { notFound, redirect } from "next/navigation"');
  });

  it("no storefront link points at /category/shirts any more", async () => {
    const { readFileSync } = await import("node:fs");
    const { execSync } = await import("node:child_process");
    const hits = execSync(
      'grep -rn "category/shirts" src --include="*.ts" --include="*.tsx" | grep -v "category-hierarchy.ts" | grep -v "lib/catalog-publication.ts" || true',
      { cwd: new URL("..", import.meta.url).pathname, encoding: "utf8" },
    ).trim();
    // Only the redirect itself and the two historical comments may
    // mention the retired slug.
    expect(hits).toBe("");
  });
});
