/** Catalogue contracts. These mirror what the backend should return. */

export type ID = string;

/** Money is stored in whole Bangladeshi Taka (BDT). */
export type Money = number;

export interface ProductImage {
  src: string;
  alt: string;
  width?: number;
  height?: number;
}

export interface ColorOption {
  /** Stable key used in variants, URLs and filters, e.g. "maroon". */
  id: string;
  name: string;
  /** Swatch color as CSS color string. */
  hex: string;
}

export interface ProductVariant {
  id: ID;
  sku: string;
  colorId: string;
  size: string;
  /** Overrides product.price when present. */
  price?: Money;
  stock: number;
}

export type ProductBadge = "new" | "bestseller" | "sale" | "limited";

export interface Product {
  /** Non-purchasable design review projection; never persisted as verified inventory. */
  reviewOnly?: boolean;
  displaySizeEstimate?: string;
  physicalStock?: number;
  fixedVariantId?: string;
  /** Display-only unavailable size options, never purchasable variants. */
  sizeOptions?: string[];
  status?: 'draft' | 'published' | 'archived';
  apparelSizing?: boolean;
  shirtAttributes?: Partial<Record<import('@/lib/catalogue-dimensions').ShirtDimension, string[]>>;
  collectionSlugs?: string[];
  actualMeasurements?: {chestInches?: number; lengthInches?: number};
  id: ID;
  slug: string;
  name: string;
  shortDescription: string;
  description: string;
  categoryId: ID;
  /** Secondary (sub) category id when assigned; listing pages match it too. */
  secondaryCategoryId?: ID;
  brandId: ID;
  price: Money;
  /** Original price before discount; omit when not on sale. */
  compareAtPrice?: Money;
  colors: ColorOption[];
  sizes: string[];
  /** Display labels from this catalogue entry’s own clothing guide; raw variant keys remain unchanged. */
  sizeLabels?: Record<string, string>;
  variants: ProductVariant[];
  /** Images per color id. Falls back to `defaultImages` when a color has none. */
  imagesByColor: Record<string, ProductImage[]>;
  defaultImages: ProductImage[];
  /**
   * Stored SEO overrides (seo_title/seo_description/meta_keywords). Absent
   * until the follow-up feed-RPC extension returns them; generateMetadata
   * falls back to name/description. Thrift products never carry
   * metaKeywords (no keywords column on thrift_intake).
   */
  seoTitle?: string;
  seoDescription?: string;
  metaKeywords?: string;
  /** YouTube video ID (11 chars) for the product video slide, when set. Absent means no video UI at all. */
  youtubeVideoId?: string;
  details: string[];
  material?: string;
  care?: string[];
  badges: ProductBadge[];
  isNewArrival: boolean;
  isFeatured: boolean;
  isBestSeller: boolean;
  rating: { average: number; count: number };
  /** ISO date string. */
  createdAt: string;
  /** ISO date string of the last product update (feed RPC `updated_at`); absent until migration 20261119001100 is applied. Sitemap lastModified only. */
  updatedAt?: string;
  tags: string[];
  /** Key into the size-guide table (see mocks/size-guides.ts). */
  sizeGuideId?: string;
}

export interface Category {
  available?: boolean;
  /**
   * True when the catalogue data call failed (feed unavailable), as
   * opposed to a genuinely empty catalogue. Only the live adapter sets
   * it; category pages use it to show an honest unavailable state for
   * the Shirts listing instead of "coming soon" during an outage.
   */
  catalogueUnavailable?: boolean;
  id: ID;
  slug: string;
  name: string;
  description: string;
  /**
   * Parent category id, when this category is a sub-category.
   * Storefront-only: the DB parent_id wins when set; until then the
   * shirt sub-categories (Casual/Formal/Check) are mapped to Shirts
   * ("cat-shirts") by lib/category-hierarchy.ts. Absent for top-level
   * categories.
   */
  parentId?: string | null;
  /**
   * Stored category SEO overrides (categories.seo_title/seo_description).
   * Read from the DB by the storefront via getPublishedCategories /
   * mergeDbCategories (src/lib/store-settings.ts); the public
   * `published_categories` RPC (migration 20261119001100) is the
   * fail-safe read path (readPublishedCategories). generateMetadata
   * falls back to name/description when absent.
   */
  seoTitle?: string;
  seoDescription?: string;
  /** ISO date string of the last category update (same read path); absent until migration 20261119001100 is applied. Sitemap lastModified only. */
  updatedAt?: string;
  image: ProductImage;
  /** Photo used by the mobile category cards. Falls back to `image`. */
  thumbnail?: ProductImage;
  /**
   * Stored category banner (categories.banner_storage_path), shown at
   * the top of the category listing when set. Absent when the DB row
   * has no banner.
   */
  banner?: ProductImage;
  sortOrder: number;
}

export interface Brand {
  id: ID;
  slug: string;
  name: string;
  description: string;
  /** Optional logo image. When absent the BrandCard renders a typographic wordmark. */
  logo?: ProductImage;
  /** Wordmark style used when there is no logo image. */
  wordmark: { fontFamily: "serif" | "sans" | "condensed" | "script"; letterSpacing?: string; weight?: number; italic?: boolean; uppercase?: boolean };
  sortOrder: number;
}

export interface Review {
  id: ID;
  productId: ID;
  author: string;
  location?: string;
  rating: number;
  title: string;
  body: string;
  createdAt: string;
  verifiedPurchase: boolean;
  size?: string;
  /** Optional customer photos (client feedback item 19): approved-review photos only, in position order. */
  photos?: { src: string; alt: string }[];
}

export interface SizeGuide {
  id: string;
  title: string;
  unit: string;
  columns: string[];
  rows: string[][];
  notes: string[];
}

export type SortOption = "featured" | "newest" | "price-asc" | "price-desc" | "rating";

export interface ProductQuery {
  shirtType?: string;
  collection?: string;
  inStock?: boolean;
  search?: string;
  categorySlugs?: string[];
  brandSlugs?: string[];
  sizes?: string[];
  colorIds?: string[];
  minPrice?: number;
  maxPrice?: number;
  sort?: SortOption;
  page?: number;
  pageSize?: number;
}

export interface Paginated<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

/** Facet values available for filtering a result set. */
export interface CatalogFacets {
  categories: { slug: string; name: string; count: number }[];
  brands: { slug: string; name: string; count: number }[];
  sizes: string[];
  /** Display labels from this catalogue entry’s own clothing guide; raw variant keys remain unchanged. */
  sizeLabels?: Record<string, string>;
  colors: ColorOption[];
  priceRange: { min: number; max: number };
}
