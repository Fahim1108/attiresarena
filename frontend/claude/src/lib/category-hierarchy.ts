import type { Category, NavItem } from "@/types";

/**
 * Category hierarchy — owner decision 2026-12-18 (supersedes the
 * 2026-11-20 Shirts-parent model). No product and no category is
 * deleted.
 *
 * The six shirt types are MAIN (top-level) categories: Casual,
 * Formal, Denim, Solid, Print, Check — display names without the
 * word "shirt", slugs unchanged (casual-shirt, formal-shirt,
 * denim-shirt, solid-shirt, print-shirt, check-shirt) so every
 * existing /category/<slug> URL keeps working. Shirts as a parent
 * category is retired: the admin hides it (published = false) and
 * /category/shirts redirects to /categories. The other primaries
 * (Pants, Sneakers, Belt, Wallet, Watches) stay hidden as they are.
 *
 * The database owns the taxonomy (mergeDbCategories in
 * lib/store-settings.ts): a row's parent_id NULL makes it
 * top-level, and its stored name is the display name. The static
 * config in src/config/catalogue.ts is only the fallback for a
 * failed DB read.
 *
 * Matching is by slug first, with the display name as a fallback
 * ONLY for rows whose slug is a generated placeholder (see
 * slugIdentifiesCategory) — a real slug always wins over the name,
 * so a new category that merely shares a shirt type's name is
 * never mistaken for that type. A renamed slug does not silently
 * drop a shirt type.
 *
 * Messy rows: besides the six proper rows there may be duplicates
 * from staging (a "Formal shirts" plural row, slug formal-shirts;
 * a "Casual shirt" row whose slug is the garbage
 * "staging-category-f7a3f419-…"). Those rows are the SAME shirt
 * type by canonical key, but they are NOT the canonical row: they
 * must never appear as their own tile (see isDuplicateShirtRow).
 * Their products still match the canonical type page through the
 * key fallback in lib/catalog-query.ts.
 */
export const PROMOTED_SHIRT_CATEGORY_SLUGS = [
  "casual-shirt",
  "formal-shirt",
  "denim-shirt",
  "solid-shirt",
  "print-shirt",
  "check-shirt",
] as const;

/**
 * All primary (top-level) categories, in shop order. The admin owns
 * these rows in the DB; the static config is only a fallback.
 * mergeDbCategories treats the DB as the source of truth once it
 * returns any of these slugs, so deleting one in admin removes its
 * tile instead of resurrecting it from the static config. Keep in
 * sync with the top-level rows of src/config/catalogue.ts (the rows
 * with no parentId).
 */
export const PRIMARY_CATEGORY_SLUGS = [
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
] as const;

/**
 * Canonical shirt-type key for a category, or null when it is not a
 * shirt type. Slug is tried first; display name second ONLY when
 * the slug is a generated placeholder (see slugIdentifiesCategory)
 * — a real slug always wins over the name.
 *
 * Normalization matters because the rows are messy (verified
 * 2026-11-20 via published_categories()): besides the six proper
 * rows there is a "Formal shirts" duplicate (slug formal-shirts)
 * and a "Casual shirt" row whose slug is the garbage
 * "staging-category-f7a3f419-…" — without normalization those
 * products match NO shirt type: their sub-pages stay empty and
 * "Formal shirts" would even leak out as a top-level tile. The
 * normalization only collapses a plural "shirts" to "shirt" and
 * hyphens/spacing — it never touches non-shirt categories. The
 * bare type word ("casual") also matches, because promoted rows
 * are renamed without "shirt" (owner decision 2026-12-18) while a
 * mis-slugged row may carry only the bare name.
 */
export type ShirtTypeKey =
  | "casual"
  | "formal"
  | "denim"
  | "solid"
  | "print"
  | "check";

/**
 * The canonical shirt types, in shop order. One entry per type —
 * the single source for the type slug, display name and listing
 * description. The DB rows are messy (see shirtTypeKey), so
 * building lists from DB rows produced duplicate tiles and chips
 * on Preview 2026-11-21; code that needs one entry per type reads
 * this list instead.
 */
export const SHIRT_TYPE_INFO: readonly {
  key: ShirtTypeKey;
  slug: string;
  name: string;
  description: string;
}[] = [
  { key: "casual", slug: "casual-shirt", name: "Casual", description: "Everyday casual shirts." },
  { key: "formal", slug: "formal-shirt", name: "Formal", description: "Formal shirts for work and occasions." },
  { key: "denim", slug: "denim-shirt", name: "Denim", description: "Denim shirts for everyday wear." },
  { key: "solid", slug: "solid-shirt", name: "Solid", description: "Solid shirts for everyday wear." },
  { key: "print", slug: "print-shirt", name: "Print", description: "Printed shirts for everyday wear." },
  { key: "check", slug: "check-shirt", name: "Check", description: "Check-pattern shirts." },
];

export function shirtTypeInfo(key: ShirtTypeKey) {
  return SHIRT_TYPE_INFO.find((info) => info.key === key) ?? null;
}

/**
 * A slug identifies its category when it is a real slug the admin
 * chose, not a generated placeholder. The staging rows carry
 * "staging-category-<uuid>" slugs that say nothing about the
 * category — those are the ONLY rows the display name may classify
 * (see shirtTypeKey). A new category whose slug is real but whose
 * name collides with a canonical shirt type (live 2026-12-13: a new
 * PRIMARY "Denim shirt", slug denim-shirt-test) must not be
 * mistaken for that shirt type: its slug already says it is
 * something else.
 */
function slugIdentifiesCategory(category: { slug: string }): boolean {
  const slug = category.slug.trim().toLowerCase();
  return slug !== "" && !slug.startsWith("staging-");
}

export function shirtTypeKey(category: {
  slug: string;
  name: string;
}): ShirtTypeKey | null {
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
    if (normalized === "casual shirt" || normalized === "casual") return "casual";
    if (normalized === "formal shirt" || normalized === "formal") return "formal";
    if (normalized === "denim shirt" || normalized === "denim") return "denim";
    if (normalized === "solid shirt" || normalized === "solid") return "solid";
    if (normalized === "print shirt" || normalized === "print") return "print";
    if (normalized === "check shirt" || normalized === "check") return "check";
  }
  return null;
}

/**
 * A promoted shirt type: one of the six main shirt categories, by
 * canonical slug or by canonical type key (so a mis-slugged row for
 * the same type still counts for product matching — see
 * lib/catalog-query.ts). A row that merely shares the name with a
 * real slug of its own (live 2026-12-13: "Denim shirt", slug
 * denim-shirt-test) is NOT a promoted shirt type.
 */
export function isPromotedShirtCategory(category: {
  slug: string;
  name: string;
}): boolean {
  return (
    (PROMOTED_SHIRT_CATEGORY_SLUGS as readonly string[]).includes(
      category.slug.trim().toLowerCase(),
    ) || shirtTypeKey(category) !== null
  );
}

/**
 * A duplicate row for a shirt type: it IS that type by canonical
 * key, but its slug is not the type's canonical slug (the "Formal
 * shirts" plural duplicate, slug formal-shirts; a "Casual shirt"
 * row with a garbage staging slug). Duplicates must never appear
 * as their own tile or navigation item — the canonical row is the
 * only tile for the type. Their products still reach the canonical
 * type page through the key fallback in lib/catalog-query.ts.
 */
export function isDuplicateShirtRow(category: {
  slug: string;
  name: string;
}): boolean {
  const key = shirtTypeKey(category);
  if (key === null) return false;
  return shirtTypeInfo(key)?.slug !== category.slug.trim().toLowerCase();
}

/** Direct children of one category, in list order. */
export function childCategories(
  categories: readonly Category[],
  parentId: string,
): Category[] {
  return categories.filter((c) => c.parentId === parentId);
}

/** Everything except duplicate shirt rows — the top-level browse
 * list. A top-level tile needs parentId null and must not be a
 * duplicate shirt row (belt-and-braces: a duplicate with a
 * top-level parentId must never leak out as a second tile for the
 * same type). */
export function topLevelCategories(
  categories: readonly Category[],
): Category[] {
  return categories.filter(
    (c) => (c.parentId ?? null) === null && !isDuplicateShirtRow(c),
  );
}

/**
 * Two levels only (owner decision 2026-12-04: sub-category removed).
 * A category is a primary when it has no parent and is not a
 * duplicate shirt row; secondaries are a primary's direct children.
 * Legacy third-level rows (a child of a secondary) are never
 * displayed or used in admin or storefront UI — the DB row itself
 * is left untouched.
 */
export function isPrimaryCategory(category: Category): boolean {
  return (category.parentId ?? null) === null && !isDuplicateShirtRow(category);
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
      (c.parentId != null && primaryIds.has(c.parentId)),
  );
}

/**
 * A category whose page lists products (rather than "Coming Soon"):
 * the six promoted shirt categories — and, through the canonical
 * key, a mis-slugged row for the same type — plus a secondary whose
 * parent is one of the six (Fix B, 2026-12-13: a secondary added in
 * admin under a listing parent is first-class, so its own page
 * lists). A secondary under any other primary stays Coming Soon by
 * design, as does every other category. "Visible" (the category
 * exists in nav/chips/tiles) and "lists products" are separate:
 * this answers only the second question.
 */
export function isProductListingCategory(
  category: Category,
  categories: readonly Category[],
): boolean {
  if (isPromotedShirtCategory(category)) return true;
  const parentId = category.parentId ?? null;
  if (parentId === null) return false;
  const parent = categories.find((c) => c.id === parentId);
  return parent !== undefined && isPromotedShirtCategory(parent);
}

/**
 * Secondary categories of one primary, in list order. Only real DB
 * children count — a primary with no children has no secondaries.
 * Duplicate shirt rows are never secondaries either: they are the
 * same type as the canonical row, not a child of it.
 */
export function secondaryCategories(
  categories: readonly Category[],
  primary: Category,
): Category[] {
  if (!isPrimaryCategory(primary)) return [];
  return childCategories(categories, primary.id).filter(
    (c) => !isDuplicateShirtRow(c),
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
 * secondaries appear as sub-options, and on a secondary's own page
 * its parent ("All <Parent>") leads back alongside its siblings.
 * The six promoted shirt categories are primaries with no
 * secondaries, so their pages show no chips — the sibling types
 * are one tap away in the navigation and on /categories instead.
 * A legacy third-level row gets no chip group (it is not displayed
 * anywhere).
 */
export function subcategoryChipGroup(
  category: Category,
  categories: readonly Category[],
): { parent: Category; items: Category[] } | null {
  // Two levels only: a primary shows its secondaries; a secondary
  // shows its parent + siblings.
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
