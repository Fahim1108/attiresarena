import { z } from "zod";
import { parseGoogleVerification } from "@/lib/seo";
import { isValidBdPhone } from "@/lib/validation";

/**
 * Pure settings helpers and schemas shared by server code, client forms, and
 * tests. This module must stay free of "server-only" and "use server" code:
 * client components import it directly, which would be a build error if it
 * contained inline Server Actions.
 */

/**
 * Setting-key allowlist. The first 17 keys come from migration
 * 20261115000500. The rest are added by migration
 * 20261115001100_admin_v2_marketing_settings.sql, which extends both the
 * public-read policy (public-safe keys only) and admin_set_setting, plus
 * google_search_console_verification from migration 20261119000400
 * (same two places), plus bkash_number / nagad_number from migration
 * 20261206000100 (public policy + admin_set_setting, BD-phone validated),
 * plus homepage_sections from migration 20261206000200 (public policy +
 * admin_set_setting, JSON layout validated in lib/homepage-sections),
 * plus delivery_inside_barishal_city_minor /
 * delivery_outside_barishal_city_minor from migration 20261217000200
 * (admin_set_setting only — stored only, not public-readable, checkout
 * still uses private.checkout_settings until wired live).
 * SMS settings were removed: no provider was ever
 * connected and nothing was sent, so sms_provider / sms_sender_id /
 * sms_enabled are deliberately NOT setting keys any more.
 */
export const SETTING_KEYS = [
  "announcement_bar",
  "store_name",
  "contact_phone",
  "contact_email",
  "contact_address",
  // Contact hours (migration 20261128000100).
  "contact_hours",
  "whatsapp_number",
  // Payment receiving numbers (migration 20261206000100).
  "bkash_number",
  "nagad_number",
  // Homepage section layout (migration 20261206000200).
  "homepage_sections",
  "social_facebook",
  "social_instagram",
  "social_youtube",
  "social_tiktok",
  "footer_about",
  "seo_default_title",
  "seo_default_description",
  "seo_social_image_path",
  "seo_page_overrides",
  "logo_storage_path",
  "favicon_storage_path",
  // Admin Panel v2 — marketing integrations (migration 011).
  "meta_pixel_id",
  "meta_pixel_events",
  "ga_measurement_id",
  "custom_head_code",
  "custom_body_code",
  // Admin Panel v2 — extended SEO (migration 011).
  "seo_keywords",
  "seo_og_title",
  "seo_og_description",
  "seo_og_image_url",
  "seo_twitter_card",
  "seo_canonical_base_url",
  "seo_robots",
  "seo_sitemap",
  // SEO follow-up M-B (migration 20261119000400).
  "google_search_console_verification",
  // Admin Panel v2 — general display settings (migration 011).
  "display_currency",
  "display_timezone",
  "low_stock_threshold",
  // Delivery charges (migration 20261217000200). Stored only: checkout
  // still charges the live ৳50/৳140 from private.checkout_settings until
  // Fahim approves wiring these values live. Not public-readable.
  "delivery_inside_barishal_city_minor",
  "delivery_outside_barishal_city_minor",
] as const;

export type SettingKey = (typeof SETTING_KEYS)[number];

export function isSettingKey(value: unknown): value is SettingKey {
  return (
    typeof value === "string" &&
    (SETTING_KEYS as readonly string[]).includes(value)
  );
}

export const ANNOUNCEMENT_SCHEMA = z.object({
  text: z.string().trim().min(1).max(200),
  visible: z.boolean(),
});

export const STORE_SETTINGS_SCHEMA = z.object({
  store_name: z.string().trim().min(1).max(120),
  contact_phone: z.string().trim().max(40),
  contact_email: z.string().trim().max(254),
  contact_address: z.string().trim().max(500),
  contact_hours: z.string().trim().max(120),
  whatsapp_number: z.string().trim().max(20),
  bkash_number: z.string().trim().max(20),
  nagad_number: z.string().trim().max(20),
  social_facebook: z.string().trim().max(500),
  social_instagram: z.string().trim().max(500),
  social_youtube: z.string().trim().max(500),
  social_tiktok: z.string().trim().max(500),
  footer_about: z.string().trim().max(1000),
});

const SOCIAL_URL = z
  .string()
  .trim()
  .max(500)
  .refine(
    (value) => value === "" || /^https?:\/\//.test(value),
    "Social links must start with http:// or https://.",
  );

export const STORE_SETTINGS_VALIDATED = STORE_SETTINGS_SCHEMA.extend({
  contact_email: z
    .string()
    .trim()
    .max(254)
    .refine(
      (value) => value === "" || z.email().safeParse(value).success,
      "Enter a valid email address.",
    ),
  whatsapp_number: z
    .string()
    .trim()
    .max(20)
    .refine(
      (value) => value === "" || /^\+?[0-9]{8,15}$/.test(value),
      "Enter digits only, optionally starting with +.",
    ),
  bkash_number: z
    .string()
    .trim()
    .max(20)
    .refine(
      (value) => value === "" || isValidBdPhone(value),
      "Enter a valid Bangladeshi mobile number for bKash.",
    ),
  nagad_number: z
    .string()
    .trim()
    .max(20)
    .refine(
      (value) => value === "" || isValidBdPhone(value),
      "Enter a valid Bangladeshi mobile number for Nagad.",
    ),
  social_facebook: SOCIAL_URL,
  social_instagram: SOCIAL_URL,
  social_youtube: SOCIAL_URL,
  social_tiktok: SOCIAL_URL,
});

export const SEO_PAGE_SLUGS = ["home", "shop", "about", "contact"] as const;
export type SeoPageSlug = (typeof SEO_PAGE_SLUGS)[number];

export const SEO_DEFAULTS_SCHEMA = z.object({
  seo_default_title: z.string().trim().max(200),
  seo_default_description: z.string().trim().max(500),
  seo_page_overrides: z.record(
    z.enum(SEO_PAGE_SLUGS),
    z.object({
      title: z.string().trim().max(200),
      description: z.string().trim().max(500),
    }),
  ),
});

export type StoreSettingsMap = Record<string, unknown>;

export function settingString(
  settings: StoreSettingsMap | null | undefined,
  key: SettingKey,
): string {
  const value = settings?.[key];
  return typeof value === "string" ? value : "";
}

/** Setting keys that only an owner may write (enforced by RPC + action). */
export const OWNER_ONLY_SETTING_KEYS: readonly SettingKey[] = [
  "custom_head_code",
  "custom_body_code",
];

export function isOwnerOnlySettingKey(key: string): boolean {
  return (OWNER_ONLY_SETTING_KEYS as readonly string[]).includes(key);
}

/** Maximum stored length for one custom-code slot (head or footer). */
export const MAX_CUSTOM_CODE_LENGTH = 20000;

// ---------------------------------------------------------------------------
// Marketing integrations (Admin Panel v2, item 9)
// ---------------------------------------------------------------------------

export const PIXEL_EVENTS = [
  "PageView",
  "ViewContent",
  "AddToCart",
  "InitiateCheckout",
  "Purchase",
] as const;
export type PixelEventName = (typeof PIXEL_EVENTS)[number];

export type PixelEventsConfig = Record<PixelEventName, boolean>;

/**
 * Pixel events that actually fire on the storefront. All five are wired
 * (2027-01-01): PageView in MarketingScripts, ViewContent on the product
 * page, AddToCart in the purchase panel, InitiateCheckout and Purchase in
 * the checkout form — each behind its own admin toggle and the shared
 * trackPixelEvent guard, so a saved config can keep any of them on.
 */
export const PIXEL_LIVE_EVENTS: readonly PixelEventName[] = PIXEL_EVENTS;

export function sanitizePixelEvents(events: PixelEventsConfig): PixelEventsConfig {
  const sanitized: PixelEventsConfig = {
    PageView: false,
    ViewContent: false,
    AddToCart: false,
    InitiateCheckout: false,
    Purchase: false,
  };
  for (const event of PIXEL_LIVE_EVENTS) {
    sanitized[event] = events[event];
  }
  return sanitized;
}

export const PIXEL_EVENTS_SCHEMA = z.object({
  PageView: z.boolean(),
  ViewContent: z.boolean(),
  AddToCart: z.boolean(),
  InitiateCheckout: z.boolean(),
  Purchase: z.boolean(),
});

/** Parse a stored meta_pixel_events value; null when absent or malformed. */
export function parsePixelEvents(value: unknown): PixelEventsConfig | null {
  const parsed = PIXEL_EVENTS_SCHEMA.safeParse(value);
  return parsed.success ? parsed.data : null;
}

export const META_PIXEL_ID_PATTERN = /^\d{5,20}$/;
export const GA_MEASUREMENT_ID_PATTERN = /^G-[A-Z0-9]{4,20}$/;

export const MARKETING_SETTINGS_SCHEMA = z.object({
  meta_pixel_id: z
    .string()
    .trim()
    .max(20)
    .refine(
      (value) => value === "" || META_PIXEL_ID_PATTERN.test(value),
      "Enter the numeric Meta Pixel ID (5–20 digits).",
    ),
  meta_pixel_events: PIXEL_EVENTS_SCHEMA,
  ga_measurement_id: z
    .string()
    .trim()
    .max(24)
    .refine(
      (value) => value === "" || GA_MEASUREMENT_ID_PATTERN.test(value),
      "Enter a measurement ID like G-XXXXXXXXXX.",
    ),
});

export const CUSTOM_CODE_SCHEMA = z.object({
  custom_head_code: z.string().max(MAX_CUSTOM_CODE_LENGTH),
  custom_body_code: z.string().max(MAX_CUSTOM_CODE_LENGTH),
});

// ---------------------------------------------------------------------------
// Extended SEO (Admin Panel v2, item 11)
// ---------------------------------------------------------------------------

export const TWITTER_CARDS = ["summary", "summary_large_image"] as const;
export type TwitterCard = (typeof TWITTER_CARDS)[number];

const HTTP_URL = z
  .string()
  .trim()
  .max(500)
  .refine(
    (value) => value === "" || /^https?:\/\//.test(value),
    "Enter a full URL starting with http:// or https://.",
  );

export const SEO_ROBOTS_SCHEMA = z.object({
  index: z.boolean(),
  follow: z.boolean(),
});
export type SeoRobotsConfig = z.infer<typeof SEO_ROBOTS_SCHEMA>;

/**
 * Sitemap inclusion toggles, honoured by the live sitemap route
 * (src/app/sitemap.ts) on the production store. Preview deployments
 * always serve an empty sitemap regardless of these choices.
 */
export const SEO_SITEMAP_SCHEMA = z.object({
  includeShop: z.boolean(),
  includeCategories: z.boolean(),
  includePolicies: z.boolean(),
  includeProducts: z.boolean(),
});
export type SeoSitemapConfig = z.infer<typeof SEO_SITEMAP_SCHEMA>;

export function parseSeoRobots(value: unknown): SeoRobotsConfig | null {
  const parsed = SEO_ROBOTS_SCHEMA.safeParse(value);
  return parsed.success ? parsed.data : null;
}

export function parseSeoSitemap(value: unknown): SeoSitemapConfig | null {
  const parsed = SEO_SITEMAP_SCHEMA.safeParse(value);
  return parsed.success ? parsed.data : null;
}

export const SEO_EXTENDED_SCHEMA = z.object({
  seo_keywords: z.string().trim().max(500),
  seo_og_title: z.string().trim().max(200),
  seo_og_description: z.string().trim().max(500),
  seo_og_image_url: HTTP_URL,
  seo_twitter_card: z.enum(TWITTER_CARDS),
  seo_canonical_base_url: HTTP_URL,
  seo_robots: SEO_ROBOTS_SCHEMA,
  seo_sitemap: SEO_SITEMAP_SCHEMA,
  /**
   * Search Console verification token (M-B). Same rules as the render
   * path (parseGoogleVerification in lib/seo): trimmed, <=500 chars, no
   * whitespace or markup; empty clears it. The DB allowlist enforces
   * the same rules (migration 20261119000400) — saving fails there
   * until that migration is applied.
   */
  google_search_console_verification: z
    .string()
    .trim()
    .max(500)
    .refine(
      (value) => value === "" || parseGoogleVerification(value) !== null,
      "Enter the Google Search Console verification token (no spaces or markup).",
    ),
});

// ---------------------------------------------------------------------------
// General display settings (Admin Panel v2, item 12 — light set)
// ---------------------------------------------------------------------------

/**
 * Display-only general settings. These labels are shown in the admin and
 * stored for future display use; they do not change prices, dates or
 * checkout behaviour. Deliberately absent: tax, shipping, payment,
 * language and date-format settings (no such behaviour exists to
 * configure). The low-stock threshold is a display value only: inventory
 * low-stock flags come from the inventory table, not this setting.
 */
export const GENERAL_DISPLAY_SCHEMA = z.object({
  display_currency: z.string().trim().min(1).max(12),
  display_timezone: z.string().trim().min(1).max(64),
  low_stock_threshold: z.number().int().min(0).max(999),
});

export function parseLowStockThreshold(value: unknown): number | null {
  if (typeof value === "number" && Number.isInteger(value) && value >= 0 && value <= 999) {
    return value;
  }
  if (typeof value === "string" && /^\d{1,3}$/.test(value.trim())) {
    return Number.parseInt(value.trim(), 10);
  }
  return null;
}

// ---------------------------------------------------------------------------
// Delivery charges (admin findings group D, 2026-12-17)
// ---------------------------------------------------------------------------

/**
 * Live checkout charges (migration 20261121000200, private.checkout_settings
 * + src/config/commerce.ts): ৳50 inside Barishal City, ৳140 outside.
 * These are the defaults the admin form shows when no stored value exists.
 * Free delivery was deliberately removed, so a charge below ৳1 is invalid.
 */
export const DELIVERY_CHARGE_DEFAULTS = {
  insideBarishalCityMinor: 5000,
  outsideBarishalCityMinor: 14000,
} as const;

/** Stored delivery charges are minor-unit integers from ৳1 to ৳1000. */
export const DELIVERY_CHARGE_MINOR_MIN = 100;
export const DELIVERY_CHARGE_MINOR_MAX = 100000;

export function parseDeliveryChargeMinor(value: unknown): number | null {
  if (
    typeof value === "number" &&
    Number.isInteger(value) &&
    value >= DELIVERY_CHARGE_MINOR_MIN &&
    value <= DELIVERY_CHARGE_MINOR_MAX
  ) {
    return value;
  }
  return null;
}

/** Stored charge or the live default when absent/invalid. */
export function deliveryChargeMinorOrDefault(
  value: unknown,
  fallbackMinor: number,
): number {
  return parseDeliveryChargeMinor(value) ?? fallbackMinor;
}

/** BDT text ("50.00") for a form field from a stored minor-unit value. */
export function deliveryChargeFieldValue(
  value: unknown,
  fallbackMinor: number,
): string {
  return (deliveryChargeMinorOrDefault(value, fallbackMinor) / 100).toFixed(2);
}
