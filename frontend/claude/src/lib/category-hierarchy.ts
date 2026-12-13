import type { Category, NavItem } from "@/types";

/**
 * Category hierarchy — owner decision 2026-11-20 (voice, supersedes the
 * old delete/reassign plan). No product and no category is deleted.
 *
 * Shirts is the MAIN (parent) category. Casual shirt, Formal shirt,
 * Denim shirt and Check shirt are its sub-categories. The database
 * rows for the four sub-categories still carry parent_id NULL today
 * (and there is no Shirts row in the admin categories table at all —
 * Shirts is static config), so the storefront maps them to Shirts by
 * slug/name here until the rows are given a real parent in the admin
 * UI. A real parent_id in the DB always wins over this mapping (see
 * mergeDbCategories in lib/store-settings.ts).
 *
 * Matching is by slug first, with the display name as a fallback
 * ONLY for rows whose slug is a generated placeholder (see
 * slugIdentifiesCategory) — a real slug always wins over the name,
 * so a new category that merely shares a canonical type's name is
 * never mistaken for that type. A renamed slug does not silently
 * drop a sub-category.
 */
export const SHIRT_PARENT_SLUG = "shirts";
export const SHIRT_PARENT_ID = "cat-shirts";

/**
 * The six primary (top-level) categories, in shop order. Client
 * feedback 2026-11-24 item 4: the admin owns these rows in the DB;
 * the static config is only a fallback. mergeDbCategories treats the
 * DB as the source of truth once it returns any of these slugs (or a
 * parented shirt sub-category — see store-settings.ts), so deleting
 * one in admin removes its tile instead of resurrecting it from the
 * static config. Keep in sync with the top-level rows of
 * src/config/catalogue.ts (the rows with no parentId).
 */
export const PRIMARY_CATEGORY_SLUGS = [
  "shirts",
  "pants",
  "sneakers",
  "belts",
  "wallets",
  "watches",
] as const;

export const SHIRT_SUBCATEGORY_SLUGS = [
  "casual-shirt",
  "formal-shirt",
  "denim-shirt",
  "check-shirt",
] as const;

/**
 * Canonical shirt-type key for a category, or null when it is not a
 * shirt sub-category. Slug is tried first; display name second
 * ONLY when the slug is a generated placeholder (see
 * slugIdentifiesCategory) — a real slug always wins over the name.
 *
 * Normalization matters because the STAGING rows are messy (verified
 * 2026-11-20 via published_categories()): besides the three proper
 * rows there is a "Formal shirts" duplicate (slug formal-shirts, id
 * 22566784-0723-4cef-8e1e-7007084306d9 — the TEST Shirt's category)
 * and a "Casual shirt" row whose slug is the garbage
 * "staging-category-f7a3f419-…" (id f7a3f419-…, the lifecycle
 * shirt's category). Without normalization those two products match
 * NO sub-category: their chips stay (0), their sub-pages stay empty,
 * and "Formal shirts" would even leak out as a top-level tile. The
 * normalization only collapses a plural "shirts" to "shirt" and
 * hyphens/spacing — it never touches non-shirt categories.
 */
export type ShirtSubKey = "casual" | "formal" | "denim" | "check";

/**
 * The canonical shirt types, in chip order. One entry per type — the
 * single source for the chip slug, display name and listing
 * description. The DB rows are messy (see shirtSubKey): besides the
 * three proper rows there is a "Formal shirts" plural duplicate and
 * a "Casual shirt" row whose slug is garbage, so building the chip
 * list from DB rows produced 6 chips on Preview 2026-11-21
 * (Casual, Formal, Formal shirts, check, Casual again, all with
 * mixed casing) and the Casual chip linked to the garbage slug.
 * Chips are built from this list instead, so there is exactly one
 * chip per type, with the canonical name and slug.
 */
export const SHIRT_SUBCATEGORY_INFO: readonly {
  key: ShirtSubKey;
  slug: string;
  name: string;
  description: string;
}[] = [
  { key: "casual", slug: "casual-shirt", name: "Casual shirt", description: "Everyday casual shirts." },
  { key: "formal", slug: "formal-shirt", name: "Formal shirt", description: "Formal shirts for work and occasions." },
  { key: "denim", slug: "denim-shirt", name: "Denim shirt", description: "Denim shirts for everyday wear." },
  { key: "check", slug: "check-shirt", name: "Check shirt", description: "Check-pattern shirts." },
];

export function canonicalShirtSubcategory(key: ShirtSubKey) {
  return SHIRT_SUBCATEGORY_INFO.find((info) => info.key === key) ?? null;
}

/**
 * A slug identifies its category when it is a real slug the admin
 * chose, not a generated placeholder. The staging rows carry
 * "staging-category-<uuid>" slugs that say nothing about the
 * category — those are the ONLY rows the display name may classify
 * (see shirtSubKey). A new category whose slug is real but whose
 * name collides with a canonical shirt type (live 2026-12-13: a new
 * PRIMARY "Denim shirt", slug denim-shirt-test) must not be
 * mistaken for that shirt secondary: its slug already says it is
 * something else.
 */
function slugIdentifiesCategory(category: { slug: string }): boolean {
  const slug = category.slug.trim().toLowerCase();
  return slug !== "" && !slug.startsWith("staging-");
}

export function shirtSubKey(category: {
  slug: string;
  name: string;
}): ShirtSubKey | null {
  // The slug is the identity when it has one; the name is only a
  // rescue for rows whose slug is a generated placeholder.
  const values = slugIdentifiesCategory(category)
    ? [category.slug]
    : [category.slug, category.name];
  for (const value of values) {
    const normalized = value
      .trim()
      .toLowerCase()
      .replace(/-/g, " ")
      .replace(/\bshirts\b/g, "shirt")
      .replace(/\s+/g, " ")
      .trim();
    if (normalized === "casual shirt") return "casual";
    if (normalized === "formal shirt") return "formal";
    if (normalized === "denim shirt") return "denim";
    if (normalized === "check shirt") return "check";
  }
  return null;
}

export function isShirtSubcategory(category: {
  slug: string;
  name: string;
}): boolean {
  return (
    (SHIRT_SUBCATEGORY_SLUGS as readonly string[]).includes(
      category.slug.trim().toLowerCase(),
    ) || shirtSubKey(category) !== null
  );
}

/**
 * The four shirt types, in list order — shown inside Shirts.
 * Deduplicated by canonical shirt key: the merged category list
 * carries both the static rows and the messy DB rows (a "Formal
 * shirts" plural duplicate, a "Casual shirt" row with a garbage
 * slug), so filtering it raw produced one chip per ROW — 5 sub
 * chips on Preview 2026-11-21, with "Casual shirt" twice and the
 * Casual chip linking to the garbage slug. Each returned row keeps
 * the first matching DB row's id/photo (so its products still
 * match) but carries the canonical slug, name and description, in
 * canonical order. A type with no row at all is omitted.
 */
export function shirtSubcategories(
  categories: readonly Category[],
): Category[] {
  const out: Category[] = [];
  for (const info of SHIRT_SUBCATEGORY_INFO) {
    const row = categories.find((c) => shirtSubKey(c) === info.key);
    if (!row) continue;
    out.push({
      ...row,
      slug: info.slug,
      name: info.name,
      description: info.description,
      parentId: row.parentId ?? SHIRT_PARENT_ID,
    });
  }
  return out;
}

/** Everything except the shirt sub-categories — the top-level browse list.
 * Client feedback 2026-11-24 item 3: a secondary category NEVER shows
 * as a top-level tile. The old filter only excluded the four shirt
 * types by slug/name, so a child category with a real parent (e.g. a
 * "White Sneakers" row under Sneakers) leaked out as a tile. A
 * top-level tile now needs parentId null AND must not be a shirt
 * sub-category (belt-and-braces: merged shirt subs carry
 * parentId cat-shirts already, but static-only rows must stay hidden
 * even if their parentId is ever missing). */
export function topLevelCategories(
  categories: readonly Category[],
): Category[] {
  return categories.filter(
    (c) => (c.parentId ?? null) === null && !isShirtSubcategory(c),
  );
}

/** Direct children of one category, in list order. */
export function childCategories(
  categories: readonly Category[],
  parentId: string,
): Category[] {
  return categories.filter((c) => c.parentId === parentId);
}

/**
 * Two levels only (owner decision 2026-12-04: sub-category removed).
 * A category is a primary when it has no parent and is not a shirt
 * secondary; secondaries are a primary's direct children. Legacy
 * third-level rows (a child of a secondary, e.g. "test subject"
 * under Check shirt) are never displayed or used in admin or
 * storefront UI — the DB row itself is left untouched.
 */
export function isPrimaryCategory(category: Category): boolean {
  return (category.parentId ?? null) === null && !isShirtSubcategory(category);
}

/** Categories that may be shown: primaries + their secondaries. */
export function twoLevelCategories(
  categories: readonly Category[],
): Category[] {
  const primaryIds = new Set(
    topLevelCategories(categories).map((c) => c.id),
  );
  return categories.filter(
    (c) =>
      isPrimaryCategory(c) ||
      isShirtSubcategory(c) ||
      (c.parentId != null && primaryIds.has(c.parentId)),
  );
}

/**
 * A category whose page lists products (rather than "Coming Soon"):
 * Shirts itself, any canonical shirt sub-category, and any secondary
 * parented under Shirts — including secondaries added in admin after
 * the canonical four (e.g. "Oxford shirt", hide/visible fix
 * 2026-12-13). A secondary under any other primary lists no products
 * by design: its page stays "Coming Soon" while the category itself
 * still shows in nav and chips. "Visible" (the category exists in
 * nav/chips/tiles) and "lists products" are separate: this answers
 * only the second question.
 */
export function isProductListingCategory(category: Category): boolean {
  return (
    category.slug === SHIRT_PARENT_SLUG ||
    isShirtSubcategory(category) ||
    (category.parentId ?? null) === SHIRT_PARENT_ID
  );
}

/**
 * Secondary categories of one primary, in list order. Shirts returns
 * its canonical deduped list first, then any non-canonical child
 * added in admin (e.g. "Oxford shirt") in list order — a new
 * secondary is first-class, not invisible (hide/visible fix
 * 2026-12-13). Every other primary uses its real DB children. A
 * secondary (or legacy third-level row) has no secondaries of its
 * own — there is no third level any more.
 */
export function secondaryCategories(
  categories: readonly Category[],
  primary: Category,
): Category[] {
  if (primary.slug === SHIRT_PARENT_SLUG) {
    // Canonical types first, deduped by key so messy staging rows
    // collapse to one chip per type; then non-canonical children
    // (already canonical by key are skipped — they are in the list
    // above with the canonical slug/name).
    const seen = new Set<string>();
    const out: Category[] = [];
    for (const row of shirtSubcategories(categories)) {
      seen.add(row.id);
      out.push(row);
    }
    for (const child of childCategories(categories, primary.id)) {
      if (shirtSubKey(child) !== null) continue;
      if (seen.has(child.id)) continue;
      seen.add(child.id);
      out.push(child);
    }
    return out;
  }
  if (!isPrimaryCategory(primary)) return [];
  return childCategories(categories, primary.id).filter(
    (c) => !isShirtSubcategory(c),
  );
}

export interface PrimaryCategoryGroup {
  primary: Category;
  secondaries: Category[];
}

/**
 * Every visible primary with its secondaries — the single source
 * for the hamburger/desktop navigation and the Shop by Categories
 * tiles, so a primary added in admin appears in both automatically.
 */
export function primaryCategoryGroups(
  categories: readonly Category[],
): PrimaryCategoryGroup[] {
  return topLevelCategories(categories).map((primary) => ({
    primary,
    secondaries: secondaryCategories(categories, primary),
  }));
}

/**
 * The sub-category chip group for a category page, or null when the
 * page has no sub-options. Client feedback 2026-11-24 item 3: the
 * rule is generic, not shirts-only — inside ANY primary's page its
 * secondaries appear as sub-options (Shirts → All Shirts, Casual,
 * Formal, Check, plus any secondary added in admin; Sneakers → White
 * Sneakers, Black Sneakers), and on a secondary's own page its parent
 * ("All <Parent>") leads back alongside its siblings. Shirts keeps
 * its canonical deduped list first (messy staging rows collapse to
 * one chip per type); every other category uses its real DB children
 * by parentId.
 */
export function subcategoryChipGroup(
  category: Category,
  categories: readonly Category[],
): { parent: Category; items: Category[] } | null {
  if (category.slug === SHIRT_PARENT_SLUG || isShirtSubcategory(category)) {
    const parent = categories.find((c) => c.slug === SHIRT_PARENT_SLUG);
    // Shirts itself may be absent (hidden) while a sub-category page
    // is visited directly: fall back to the canonical list so the
    // chips still render, with the visited category as the parent.
    const items = parent
      ? secondaryCategories(categories, parent)
      : shirtSubcategories(categories);
    return items.length > 0 ? { parent: parent ?? category, items } : null;
  }
  // Two levels only: a primary shows its secondaries; a secondary
  // shows its parent + siblings. A legacy third-level row gets no
  // chip group (it is not displayed anywhere).
  if (isPrimaryCategory(category)) {
    const items = secondaryCategories(categories, category);
    return items.length > 0 ? { parent: category, items } : null;
  }
  const parentId = category.parentId ?? null;
  if (parentId !== null) {
    const parent = categories.find((c) => c.id === parentId);
    if (parent && isPrimaryCategory(parent)) {
      return { parent, items: secondaryCategories(categories, parent) };
    }
  }
  return null;
}

/**
 * Navigation items for every primary category, with its secondary
 * names as dropdown/expand children (owner request 2026-12-04:
 * primaries in the navigation, secondaries on hover/tap; in the
 * hamburger menu the primaries sit inside a "Category" item after
 * Home — see MobileMenu). Primaries without secondaries are plain
 * links.
 */
export function categoryNavItems(
  categories: readonly Category[],
): NavItem[] {
  return primaryCategoryGroups(categories).map(({ primary, secondaries }) => ({
    label: primary.name,
    href: `/category/${primary.slug}`,
    isCategory: true,
    ...(secondaries.length > 0
      ? {
          children: secondaries.map((s) => ({
            label: s.name,
            href: `/category/${s.slug}`,
          })),
        }
      : {}),
  }));
}
