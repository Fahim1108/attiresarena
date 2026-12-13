import { canonicalSize, publishedAvailable, SHIRT_CLASSIFICATIONS } from "./catalogue-dimensions";
import { selectableStock } from "./product";
import { isProductListingCategory, isShirtSubcategory, shirtSubKey } from "./category-hierarchy";
import type { Brand, CatalogFacets, Category, Paginated, Product, ProductQuery, SortOption } from "@/types";

export const DEFAULT_PAGE_SIZE = 12;

export const SORT_OPTIONS: { value: SortOption; label: string }[] = [
  { value: "featured", label: "Featured" },
  { value: "newest", label: "Newest" },
  { value: "price-asc", label: "Price: Low to High" },
  { value: "price-desc", label: "Price: High to Low" },
  { value: "rating", label: "Top Rated" },
];

const list = (v: string | string[] | undefined): string[] | undefined => {
  if (!v) return undefined;
  const arr = (Array.isArray(v) ? v : v.split(",")).map((s) => s.trim()).filter(Boolean);
  return arr.length ? arr : undefined;
};

const num = (v: string | string[] | undefined): number | undefined => {
  const s = Array.isArray(v) ? v[0] : v;
  if (!s) return undefined;
  const n = Number(s);
  return Number.isFinite(n) ? n : undefined;
};

/** Parses URL search params (as given to a Next.js page) into a ProductQuery. */
export function parseProductQuery(sp: Record<string, string | string[] | undefined>): ProductQuery & { offers?: boolean } {
  const sort = (Array.isArray(sp.sort) ? sp.sort[0] : sp.sort) as SortOption | undefined;
  return {
    search: (Array.isArray(sp.q) ? sp.q[0] : sp.q) || undefined,
    categorySlugs: list(sp.category),
    brandSlugs: list(sp.brand),
    sizes: list(sp.sizes),
    colorIds: undefined,
    shirtType: typeof sp.shirt === 'string' ? sp.shirt : undefined,
    collection: typeof sp.collection === 'string' ? sp.collection : undefined,
    inStock: sp.available === '1',
    minPrice: num(sp.min),
    maxPrice: num(sp.max),
    sort: SORT_OPTIONS.some((o) => o.value === sort) ? sort : undefined,
    page: num(sp.page),
    offers: sp.offers === "1",
  };
}

/** Builds a query string from a ProductQuery (inverse of parseProductQuery). */
export function toSearchParams(q: ProductQuery & { offers?: boolean }): URLSearchParams {
  const p = new URLSearchParams();
  if (q.search) p.set("q", q.search);
  if (q.categorySlugs?.length) p.set("category", q.categorySlugs.join(","));
  if (q.brandSlugs?.length) p.set("brand", q.brandSlugs.join(","));
  if (q.sizes?.length) p.set("sizes", q.sizes.join(","));
  if (q.shirtType) p.set('shirt', q.shirtType);
  if (q.collection) p.set('collection', q.collection);
  if (q.inStock) p.set('available', '1');
  if (q.minPrice !== undefined) p.set("min", String(q.minPrice));
  if (q.maxPrice !== undefined) p.set("max", String(q.maxPrice));
  if (q.sort && q.sort !== "featured") p.set("sort", q.sort);
  if (q.offers) p.set("offers", "1");
  if (q.page && q.page > 1) p.set("page", String(q.page));
  return p;
}

function matchesSearch(p: Product, term: string, categories: Category[], brands: Brand[]): boolean {
  const t = term.toLowerCase();
  const cat = categories.find((c) => c.id === p.categoryId)?.name ?? "";
  const brand = brands.find((b) => b.id === p.brandId)?.name ?? "";
  return [p.name, p.shortDescription, cat, brand, ...p.tags, ...p.colors.map((c) => c.name)]
    .join(" ")
    .toLowerCase()
    .includes(t);
}

/**
 * Category matching for listing queries. The static taxonomy uses ids
 * like "cat-shirts", but admin-published products keep their database
 * category UUID, which matches no static id. The storefront is
 * shirts-only by design, so a product whose category matches no static
 * category at all is a published shirt: it belongs under "shirts" and
 * never under a non-shirt slug. Products in a shirt sub-category
 * (Casual/Formal/Check — children of Shirts) also belong under
 * "shirts", while still matching their own sub-category page.
 */
function matchesSingleCategory(p: Product, category: Category, categories: Category[]): boolean {
  if (p.categoryId === category.id) return true;
  // Secondary assignment counts too: a shirt filed primary=Shirts,
  // secondary=Check belongs on the Check page (handover QA
  // 2026-12-04: sub-pages showed 0 because only categoryId matched).
  if (p.secondaryCategoryId && p.secondaryCategoryId === category.id) return true;
  if (category.slug !== "shirts") {
    // A sub-category page also matches products assigned to a
    // duplicate / mis-slugged row for the SAME shirt type, by
    // canonical sub key: staging has "Formal shirts" (plural,
    // slug formal-shirts) and a "Casual shirt" row whose slug is
    // "staging-category-f7a3f419-…" — neither id equals the proper
    // sub-category id, but both are the same shirt type. Without
    // this their chips stay (0) and their sub-pages stay empty
    // even though the products ARE assigned to that type.
    if (!isShirtSubcategory(category)) return false;
    const ownersCategory = categories.find((c) => c.id === p.categoryId);
    const key = ownersCategory ? shirtSubKey(ownersCategory) : null;
    if (key !== null && key === shirtSubKey(category)) return true;
    const secondaryCategory = p.secondaryCategoryId
      ? categories.find((c) => c.id === p.secondaryCategoryId)
      : undefined;
    const secondaryKey = secondaryCategory ? shirtSubKey(secondaryCategory) : null;
    return secondaryKey !== null && secondaryKey === shirtSubKey(category);
  }
  const ownersCategory = categories.find((c) => c.id === p.categoryId);
  if (!ownersCategory) return true;
  // Hide/visible fix 2026-12-13: a product belongs under Shirts when
  // its category is Shirts or ANY secondary under Shirts — not just
  // the four canonical types. A secondary added in admin (e.g.
  // "Oxford shirt") is a Shirts secondary by parentId, so its
  // products list on /category/shirts exactly like a Casual product.
  if (isProductListingCategory(ownersCategory)) return true;
  const secondaryCategory = p.secondaryCategoryId
    ? categories.find((c) => c.id === p.secondaryCategoryId)
    : undefined;
  return secondaryCategory !== undefined && isProductListingCategory(secondaryCategory);
}

function matchesCategories(p: Product, catIds: readonly (string | undefined)[] | undefined, categories: Category[]): boolean {
  if (!catIds?.length) return true;
  return catIds.some((id) => {
    const category = categories.find((c) => c.id === id);
    return category !== undefined && matchesSingleCategory(p, category, categories);
  });
}

/**
 * Pure in-memory implementation of catalogue filtering, used by the mock adapter.
 * A real backend should implement the same semantics in SQL.
 */
export function queryProducts(
  products: Product[],
  categories: Category[],
  brands: Brand[],
  query: ProductQuery & { offers?: boolean },
): Paginated<Product> & { facets: CatalogFacets } {
  const catIds = query.categorySlugs?.map((s) => categories.find((c) => c.slug === s)?.id).filter(Boolean);
  const brandIds = query.brandSlugs?.map((s) => brands.find((b) => b.slug === s)?.id).filter(Boolean);

  // Base set: everything except price/size/color filters, used for facet counts.
  const base = products.filter(
    (p) =>
      (p.status === "published" || p.reviewOnly === true) &&
      (!query.search || matchesSearch(p, query.search, categories, brands)) &&
      (!query.offers || (p.compareAtPrice ?? 0) > p.price),
  );

  let items = base.filter(
    (p) =>
      matchesCategories(p, catIds, categories) &&
      (!brandIds?.length || brandIds.includes(p.brandId)) &&
      (!query.sizes?.length || p.variants.some(v => v.stock > 0 && query.sizes!.some(size => canonicalSize(size) ? p.apparelSizing && canonicalSize(v.size) === canonicalSize(size) : v.size === size))) &&
      (!query.inStock || (p.status === "published" && selectableStock(p) > 0) || (p.reviewOnly && (p.physicalStock ?? 0) > 0)) &&
      (!query.collection || (publishedAvailable(p) && p.collectionSlugs?.includes(query.collection))) &&
      (!query.shirtType || (SHIRT_CLASSIFICATIONS.some(([d,value]) => value === query.shirtType && p.shirtAttributes?.[d]?.includes(value)))) &&
      (query.minPrice === undefined || p.price >= query.minPrice) &&
      (query.maxPrice === undefined || p.price <= query.maxPrice),
  );

  switch (query.sort ?? "featured") {
    case "newest":
      items = [...items].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      break;
    case "price-asc":
      items = [...items].sort((a, b) => a.price - b.price);
      break;
    case "price-desc":
      items = [...items].sort((a, b) => b.price - a.price);
      break;
    case "rating":
      items = [...items].sort((a, b) => b.rating.average - a.rating.average || b.rating.count - a.rating.count);
      break;
    default:
      items = [...items].sort((a, b) => Number(b.isFeatured) - Number(a.isFeatured) || Number(b.isBestSeller) - Number(a.isBestSeller));
  }

  const pageSize = query.pageSize ?? DEFAULT_PAGE_SIZE;
  const total = items.length;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const page = Math.min(Math.max(1, query.page ?? 1), totalPages);

  const facetProducts = base.filter(p => matchesCategories(p, catIds, categories) && (!brandIds?.length || brandIds.includes(p.brandId)));
  const colorMap = new Map<string, Product["colors"][number]>();
  facetProducts.forEach((p) => p.colors.forEach((c) => colorMap.set(c.id, c)));
  const sizeOrder = ["S", "M", "L", "XL", "2XL", "3XL", "4XL", "5XL", "6XL", "7XL", "8XL", "9XL", "10XL"];
  const sizes = Array.from(new Set(facetProducts.filter(p=>p.apparelSizing || (catIds?.length && p.sizes.some(s=>s!=="One Size"))).flatMap((p) => p.variants.filter(v=>v.stock>0).map(v=>canonicalSize(v.size)??v.size)))).sort((a, b) => {
    const ia = sizeOrder.indexOf(a), ib = sizeOrder.indexOf(b);
    if (ia !== -1 || ib !== -1) return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib);
    return Number(a) - Number(b) || a.localeCompare(b);
  });
  const prices = base.map((p) => p.price);

  return {
    items: items.slice((page - 1) * pageSize, page * pageSize),
    total,
    page,
    pageSize,
    totalPages,
    facets: {
      categories: categories
        .map((c) => ({ slug: c.slug, name: c.name, count: base.filter((p) => matchesSingleCategory(p, c, categories)).length }))
        .filter((c) => c.count > 0),
      brands: brands
        .map((b) => ({ slug: b.slug, name: b.name, count: base.filter((p) => p.brandId === b.id).length }))
        .filter((b) => b.count > 0),
      sizes,
      sizeLabels: Object.fromEntries(sizes.flatMap(size => {
        const labels = new Set(base.filter(p => matchesCategories(p, catIds, categories) && p.sizes.some(s=>(canonicalSize(s)??s)===size)).map(p => p.sizeLabels?.[size] ?? (size === "2XL" ? p.sizeLabels?.XXL : undefined) ?? size));
        return labels.size === 1 ? [[size, [...labels][0] ?? size]] : [];
      })),
      colors: Array.from(colorMap.values()),
      priceRange: { min: prices.length ? Math.min(...prices) : 0, max: prices.length ? Math.max(...prices) : 0 },
    },
  };
}

/** Number of user-applied filters (for the mobile filter badge). */
export function countActiveFilters(q: { categorySlugs?: string[]; brandSlugs?: string[]; sizes?: string[]; colorIds?: string[]; minPrice?: number; maxPrice?: number; offers?: boolean; inStock?:boolean; shirtType?:string }) {
  return (q.categorySlugs?.length ?? 0) + (q.brandSlugs?.length ?? 0) + (q.sizes?.length ?? 0) + (q.inStock ? 1 : 0) + (q.shirtType ? 1 : 0) + (q.minPrice !== undefined || q.maxPrice !== undefined ? 1 : 0) + (q.offers ? 1 : 0);
}
