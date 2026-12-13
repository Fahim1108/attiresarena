import type { Product, ProductImage } from "@/types";

export type CollectionKind = "new-arrivals" | "featured" | "trending" | "most-popular";
/** A trusted adapter must supply publication metadata, never infer it from createdAt. */
export interface MerchandisingCandidate {
  product: Product;
  status: "draft" | "published" | "archived";
  publishedAt: string;
  popularity?: { score: number; measure: "units-sold" | "paid-orders" };
}
export interface CompleteLook {
  id: string;
  title: string;
  image: ProductImage;
  productIds: string[];
  enabled: boolean;
}
export interface MerchandisingRules {
  productIds?: string[];
  softCategoryCap?: number;
  preferInStock?: boolean;
}
export function isAvailable(product: Product) {
  return product.variants.some(v => v.stock > 0);
}
export function eligibleCandidates(candidates: MerchandisingCandidate[], now = Date.now()) {
  const seen = new Set<string>();
  return candidates.filter(c => {
    const published = Date.parse(c.publishedAt);
    if (c.status !== "published" || !Number.isFinite(published) || published > now || seen.has(c.product.id)) return false;
    seen.add(c.product.id);
    return true;
  });
}

/**
 * Trusted candidates from the browsable storefront feed. Only real
 * publications qualify: design-review fixtures (reviewOnly) carry no
 * publication metadata and are excluded. publishedAt is the product's
 * createdAt, which the publication projector sets to the row's
 * published_at (set by the publish RPC) and falls back to created_at —
 * both real database timestamps, never invented.
 */
export function toMerchandisingCandidates(products: Product[]): MerchandisingCandidate[] {
  return products
    .filter((product) => !product.reviewOnly)
    .map((product) => ({
      product,
      status: "published" as const,
      publishedAt: product.createdAt,
    }));
}

/** Rank first, apply a soft category cap, then redistribute unused slots. No randomness.
 * The limit is the caller's: it defaults to 8 (one rail), but a caller that
 * paginates (the homepage) may ask for the whole ranked pool — the hard
 * ceiling is 500, the same ceiling the homepage catalogue fetch uses, so a
 * single rail never pulls an unbounded list. */
export function selectMixedProducts(candidates: MerchandisingCandidate[], options: MerchandisingRules & {
  kind: CollectionKind;
  limit?: number;
  avoidIds?: string[];
  now?: number;
}): Product[] {
  const limit = Math.max(0, Math.min(500, Math.floor(options.limit ?? 8)));
  if (!Number.isFinite(limit) || limit === 0) return [];
  const order = new Map((options.productIds ?? []).map((id, index) => [id, index]));
  const avoid = new Set(options.avoidIds);
  const curated = options.kind === "featured" || options.kind === "trending";
  const ranked = eligibleCandidates(candidates, options.now).filter(c => {
    if (curated) return order.has(c.product.id);
    if (options.kind === "most-popular") return c.popularity && Number.isFinite(c.popularity.score) && c.popularity.score > 0;
    return true;
  }).sort((a, b) => {
    const available = options.preferInStock !== false ? Number(isAvailable(b.product)) - Number(isAvailable(a.product)) : 0;
    const repeated = Number(avoid.has(a.product.id)) - Number(avoid.has(b.product.id));
    const rank = curated ? order.get(a.product.id)! - order.get(b.product.id)!
      : options.kind === "most-popular" ? b.popularity!.score - a.popularity!.score
      : Date.parse(b.publishedAt) - Date.parse(a.publishedAt);
    return available || repeated || rank || a.product.id.localeCompare(b.product.id);
  });
  const result: Product[] = [];
  const used = new Set<string>();
  const counts = new Map<string, number>();
  const requestedCap = options.softCategoryCap ?? 2;
  const softCap = Number.isFinite(requestedCap) ? Math.max(1, Math.floor(requestedCap)) : 2;
  // Give the initial mobile row/group category variety before second picks.
  let cap = 1;
  while (result.length < Math.min(limit, ranked.length)) {
    for (const { product } of ranked) {
      if (used.has(product.id) || (counts.get(product.categoryId) ?? 0) >= cap) continue;
      used.add(product.id);
      counts.set(product.categoryId, (counts.get(product.categoryId) ?? 0) + 1);
      result.push(product);
      if (result.length === limit) break;
    }
    cap = cap === 1 ? Math.max(2, softCap) : cap + 1;
  }
  return result;
}
/**
 * Resolve admin-picked products for an editable built-in section (New
 * Arrivals / Featured Picks), in pick order. Only real publications that
 * are in stock qualify: unpublished, deleted, duplicate, already-shown
 * (`avoidIds`), or out-of-stock picks are skipped, never substituted.
 * At most `limit` products (admin can pick up to 24; homepage rails
 * paginate 8 per page, collection pages show the whole list); an empty
 * result means the section renders nothing, like any enabled-but-empty
 * section.
 */
export function resolvePickedProducts(
  productIds: string[],
  candidates: MerchandisingCandidate[],
  limit: number,
  avoidIds?: ReadonlySet<string>,
  now?: number,
): Product[] {
  const cap = Math.max(0, Math.min(24, Math.floor(limit)));
  if (cap === 0 || productIds.length === 0) return [];
  const byId = new Map(
    eligibleCandidates(candidates, now).map((candidate) => [candidate.product.id, candidate.product]),
  );
  const seen = new Set<string>(avoidIds);
  const picked: Product[] = [];
  for (const id of productIds) {
    if (picked.length >= cap) break;
    if (seen.has(id)) continue;
    seen.add(id);
    const product = byId.get(id);
    if (product && isAvailable(product)) picked.push(product);
  }
  return picked;
}
export function resolveLook(look: CompleteLook, candidates: MerchandisingCandidate[]): Product[] {
  if (!look.enabled || !look.image.src || look.productIds.length < 2) return [];
  const byId = new Map(eligibleCandidates(candidates).map(c => [c.product.id, c.product]));
  const ids = [...new Set(look.productIds)];
  if (ids.length < 2) return [];
  const products = ids.map(id => byId.get(id));
  return products.every((p): p is Product => Boolean(p && isAvailable(p))) ? products : [];
}

/**
 * Picks each enabled collection section's products from the same ranked
 * pool, avoiding repeats across sections. By default every section is
 * capped at its own limit (8 when unset) — the rail look. Pass
 * `{ uncapped: true }` when the caller paginates the rail itself (the
 * homepage): each section then gets its whole ranked pool and the rail
 * shows it page by page instead of hiding everything past the cap.
 */
export function selectHomepageCollections(sections: import("@/types").HomepageSection[], candidates: MerchandisingCandidate[], options?: { uncapped?: boolean }) {
  const selected = new Map<string, Product[]>();
  let previous: string[] = [];
  for (const section of sections.filter(s => s.enabled)) {
    if (!["new-arrivals", "featured", "trending", "most-popular", "best-sellers"].includes(section.type)) continue;
    const kind = section.type === "best-sellers" ? "most-popular" : section.type as CollectionKind;
    const products = selectMixedProducts(candidates, { ...section, kind, avoidIds: previous, limit: options?.uncapped ? 500 : section.limit });
    selected.set(section.id, products);
    if (products.length) previous = products.map(p => p.id);
  }
  return selected;
}
