import "server-only";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { requireStaff, isOwner, actionOk, actionError, toActionError } from "./authorization";
import { areaRoles, PRODUCT_MEDIA_BUCKET } from "./constants";
import { draftMediaLimit, validDraftImage } from "./media-validation";
import { parseMoneyToMinor } from "./format";
import type { AdminActionResult } from "./authorization";


import {
  ANNOUNCEMENT_SCHEMA,
  CUSTOM_CODE_SCHEMA,
  GENERAL_DISPLAY_SCHEMA,
  MARKETING_SETTINGS_SCHEMA,
  PIXEL_EVENTS,
  SEO_DEFAULTS_SCHEMA,
  SEO_EXTENDED_SCHEMA,
  SEO_PAGE_SLUGS,
  STORE_SETTINGS_SCHEMA,
  STORE_SETTINGS_VALIDATED,
  TWITTER_CARDS,
  isSettingKey,
  parseDeliveryChargeMinor,
  parseLowStockThreshold,
  sanitizePixelEvents,
} from "./settings-shared";
import type {
  PixelEventsConfig,
  SettingKey,
  StoreSettingsMap,
} from "./settings-shared";
import { invalidateStorefrontContentCache } from "../store-settings";
import { HOMEPAGE_SECTIONS_SCHEMA } from "../homepage-sections";

// Re-exported so existing import sites (pages, tests) keep working; the
// definitions live in ./settings-shared so client components can import
// them without pulling in this module's inline Server Actions.
export {
  ANNOUNCEMENT_SCHEMA,
  CUSTOM_CODE_SCHEMA,
  GENERAL_DISPLAY_SCHEMA,
  MARKETING_SETTINGS_SCHEMA,
  PIXEL_EVENTS,
  SEO_DEFAULTS_SCHEMA,
  SEO_EXTENDED_SCHEMA,
  SEO_PAGE_SLUGS,
  SETTING_KEYS,
  STORE_SETTINGS_SCHEMA,
  STORE_SETTINGS_VALIDATED,
  TWITTER_CARDS,
  isOwnerOnlySettingKey,
  isSettingKey,
  parseLowStockThreshold,
  parsePixelEvents,
  parseSeoRobots,
  parseSeoSitemap,
  settingString,
} from "./settings-shared";
export type {
  PixelEventName,
  PixelEventsConfig,
  SeoPageSlug,
  SeoRobotsConfig,
  SeoSitemapConfig,
  SettingKey,
  StoreSettingsMap,
  TwitterCard,
} from "./settings-shared";

/** Load all stored settings via RLS (staff read). Null when unavailable. */
export async function getStoreSettingsMap(): Promise<StoreSettingsMap | null> {
  const session = await requireStaff(areaRoles("settings"));
  const result = await session.client
    .from("store_settings")
    .select("key, value");
  if (result.error) return null;
  const map: StoreSettingsMap = {};
  for (const row of result.data ?? []) {
    if (typeof row.key === "string") map[row.key] = row.value;
  }
  return map;
}

/** Signed display URL for a private-bucket image. Null when unavailable. */
export async function signedStorageUrl(
  storagePath: string | null | undefined,
): Promise<string | null> {
  if (!storagePath) return null;
  const session = await requireStaff();
  const signed = await session.client.storage
    .from(PRODUCT_MEDIA_BUCKET)
    .createSignedUrl(storagePath, 3600);
  if (signed.error) return null;
  return signed.data.signedUrl;
}

const IMAGE_EXTENSIONS: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};

/**
 * Validate and upload one image to the private bucket under the given
 * prefix (banners/ or brand/). Returns the storage path or an error
 * message. Enforces the 768 KiB Server Action limit and magic-byte checks.
 */
export async function uploadStorageImage(
  client: Awaited<ReturnType<typeof requireStaff>>["client"],
  file: unknown,
  prefix: "banners" | "brand",
): Promise<{ path: string } | { error: string }> {
  if (!(file instanceof File) || file.size === 0 || file.size > draftMediaLimit) {
    return { error: "Choose a JPEG, PNG or WebP image up to 768 KiB." };
  }
  const extension = IMAGE_EXTENSIONS[file.type];
  if (!extension) {
    return { error: "Choose a JPEG, PNG or WebP image up to 768 KiB." };
  }
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (!validDraftImage(bytes, file.type)) {
    return { error: "Choose a valid JPEG, PNG or WebP image up to 768 KiB." };
  }
  const path = `${prefix}/${randomUUID()}.${extension}`;
  const uploaded = await client.storage
    .from(PRODUCT_MEDIA_BUCKET)
    .upload(path, bytes, { contentType: file.type, upsert: false });
  if (uploaded.error) {
    return { error: "Upload failed. Check your access and try again." };
  }
  return { path: uploaded.data.path };
}

async function setSetting(
  client: Awaited<ReturnType<typeof requireStaff>>["client"],
  key: SettingKey,
  value: unknown,
): Promise<{ error?: string }> {
  const result = await client.rpc("admin_set_setting", {
    p_key: key,
    p_value: value,
  });
  if (result.error) {
    return { error: toActionError(result.error, "Setting could not be saved.") };
  }
  return {};
}

function formText(form: FormData, name: string): string {
  const value = form.get(name);
  return typeof value === "string" ? value : "";
}

/**
 * Revalidate the storefront after a settings save. The root layout is
 * force-dynamic and the settings reader uses `cache: "no-store"`, so a
 * saved value already applies on the next page load; this invalidation
 * additionally refreshes cached RSC payloads for visitors mid-session.
 * It only affects THIS deployment: a save on Preview never refreshes
 * Production (or vice versa) — each deployment serves its own cache.
 * Revalidation cannot wire an unwired surface: footer, announcement-bar
 * and hero overrides still need their storefront wiring to take effect.
 * The content-cache invalidation is load-bearing now: stored settings
 * are shared across requests for 60s (see src/lib/cached-loader), so
 * without it a saved value would take up to a minute to appear.
 */
function revalidateStorefrontLayout(): void {
  revalidatePath("/", "layout");
  invalidateStorefrontContentCache();
}

export async function saveStoreSettings(
  _prev: AdminActionResult | null,
  form: FormData,
): Promise<AdminActionResult> {
  "use server";
  const session = await requireStaff(areaRoles("settings"));
  // Only keys present in the submitted form are updated, so partial forms
  // (for example the theme page's store-name field) cannot wipe the rest.
  const present: Record<string, string> = {};
  for (const key of Object.keys(STORE_SETTINGS_SCHEMA.shape)) {
    if (form.has(key)) present[key] = formText(form, key);
  }
  const parsed = STORE_SETTINGS_VALIDATED.partial().safeParse(present);
  if (!parsed.success) {
    return actionError("Check the highlighted fields and try again.");
  }
  for (const [key, value] of Object.entries(parsed.data)) {
    if (value === undefined || !isSettingKey(key)) continue;
    const saved = await setSetting(session.client, key, value);
    if (saved.error) return actionError(saved.error);
  }
  revalidatePath("/admin/settings/store");
  revalidatePath("/admin/settings/theme");
  revalidatePath("/admin/settings/general");
  revalidateStorefrontLayout();
  return actionOk("Store settings saved.");
}

export async function saveAnnouncementBar(
  _prev: AdminActionResult | null,
  form: FormData,
): Promise<AdminActionResult> {
  "use server";
  const session = await requireStaff(areaRoles("content"));
  const parsed = ANNOUNCEMENT_SCHEMA.safeParse({
    text: formText(form, "text"),
    visible: form.get("visible") === "on",
  });
  if (!parsed.success) {
    return actionError("Enter announcement text of 1–200 characters.");
  }
  const saved = await setSetting(session.client, "announcement_bar", {
    text: parsed.data.text,
    visible: parsed.data.visible,
  });
  if (saved.error) return actionError(saved.error);
  revalidatePath("/admin/content/homepage");
  revalidateStorefrontLayout();
  return actionOk("Announcement bar saved.");
}

/**
 * Save the admin-managed homepage section layout (Content → Homepage).
 * The whole layout arrives as one JSON field from the section editor and
 * is validated against the same schema the storefront parser uses, so a
 * malformed layout can never be stored through this action. The RPC
 * additionally allowlists the key and checks the JSON shape (migration
 * 20261206000200); until it is applied the save fails there and the
 * homepage keeps the code defaults.
 */
export async function saveHomepageSections(
  _prev: AdminActionResult | null,
  form: FormData,
): Promise<AdminActionResult> {
  "use server";
  const session = await requireStaff(areaRoles("content"));
  let raw: unknown;
  try {
    raw = JSON.parse(formText(form, "homepage_sections"));
  } catch {
    return actionError("Homepage sections could not be read. Reload and try again.");
  }
  const parsed = HOMEPAGE_SECTIONS_SCHEMA.safeParse(raw);
  if (!parsed.success) {
    return actionError(
      parsed.error.issues[0]?.message ?? "Check the homepage sections and try again.",
    );
  }
  const saved = await setSetting(session.client, "homepage_sections", parsed.data);
  if (saved.error) return actionError(saved.error);
  revalidatePath("/admin/content/homepage");
  revalidateStorefrontLayout();
  return actionOk("Homepage sections saved.");
}

export async function saveSeoSettings(
  _prev: AdminActionResult | null,
  form: FormData,
): Promise<AdminActionResult> {
  "use server";
  const session = await requireStaff(areaRoles("settings"));
  // Defaults update only when present in the form. Page overrides update
  // only when at least one override field is present; forms that submit
  // overrides always submit all eight fields (visible or hidden).
  const hasOverrides = SEO_PAGE_SLUGS.some(
    (slug) => form.has(`seo_${slug}_title`) || form.has(`seo_${slug}_description`),
  );
  const overrides: Record<string, { title: string; description: string }> = {};
  for (const slug of SEO_PAGE_SLUGS) {
    overrides[slug] = {
      title: formText(form, `seo_${slug}_title`),
      description: formText(form, `seo_${slug}_description`),
    };
  }
  const parsed = SEO_DEFAULTS_SCHEMA.safeParse({
    seo_default_title: formText(form, "seo_default_title"),
    seo_default_description: formText(form, "seo_default_description"),
    seo_page_overrides: overrides,
  });
  if (!parsed.success) {
    return actionError("Check the SEO fields and try again.");
  }
  if (form.has("seo_default_title")) {
    const defaults = await setSetting(
      session.client,
      "seo_default_title",
      parsed.data.seo_default_title,
    );
    if (defaults.error) return actionError(defaults.error);
  }
  if (form.has("seo_default_description")) {
    const description = await setSetting(
      session.client,
      "seo_default_description",
      parsed.data.seo_default_description,
    );
    if (description.error) return actionError(description.error);
  }
  if (hasOverrides) {
    const pages = await setSetting(
      session.client,
      "seo_page_overrides",
      parsed.data.seo_page_overrides,
    );
    if (pages.error) return actionError(pages.error);
  }
  revalidatePath("/admin/marketing/seo");
  revalidatePath("/admin/settings/general");
  revalidateStorefrontLayout();
  return actionOk("SEO settings saved.");
}

const BRAND_IMAGE_KEYS: Record<string, SettingKey> = {
  logo: "logo_storage_path",
  favicon: "favicon_storage_path",
  social: "seo_social_image_path",
};

export async function uploadBrandImage(
  _prev: AdminActionResult | null,
  form: FormData,
): Promise<AdminActionResult> {
  "use server";
  const session = await requireStaff(areaRoles("settings"));
  const kind = formText(form, "kind");
  const key = BRAND_IMAGE_KEYS[kind];
  if (!key) return actionError("Unknown image type.");
  const uploaded = await uploadStorageImage(
    session.client,
    form.get("image"),
    "brand",
  );
  if ("error" in uploaded) return actionError(uploaded.error);
  const saved = await setSetting(session.client, key, uploaded.path);
  if (saved.error) {
    await session.client.storage
      .from(PRODUCT_MEDIA_BUCKET)
      .remove([uploaded.path]);
    return actionError(saved.error);
  }
  revalidatePath("/admin/settings/theme");
  revalidatePath("/admin/marketing/seo");
  revalidateStorefrontLayout();
  return actionOk("Image uploaded and saved.");
}

const BRAND_IMAGE_REMOVED_MESSAGES: Record<string, string> = {
  logo: "Logo removed.",
  favicon: "Favicon removed.",
  social: "Social sharing image removed.",
};

export async function clearBrandImage(
  _prev: AdminActionResult | null,
  form: FormData,
): Promise<AdminActionResult> {
  "use server";
  const session = await requireStaff(areaRoles("settings"));
  const kind = formText(form, "kind");
  const key = BRAND_IMAGE_KEYS[kind];
  if (!key) return actionError("Unknown image type.");
  const saved = await setSetting(session.client, key, "");
  if (saved.error) return actionError(saved.error);
  revalidatePath("/admin/settings/theme");
  revalidatePath("/admin/marketing/seo");
  revalidateStorefrontLayout();
  return actionOk(BRAND_IMAGE_REMOVED_MESSAGES[kind] ?? "Image removed.");
}

// ---------------------------------------------------------------------------
// Marketing integrations (Admin Panel v2, item 9)
// ---------------------------------------------------------------------------

export async function saveMarketingSettings(
  _prev: AdminActionResult | null,
  form: FormData,
): Promise<AdminActionResult> {
  "use server";
  const session = await requireStaff(areaRoles("settings"));
  const events: PixelEventsConfig = {
    PageView: false,
    ViewContent: false,
    AddToCart: false,
    InitiateCheckout: false,
    Purchase: false,
  };
  for (const event of PIXEL_EVENTS) {
    events[event] = form.get(`pixel_${event}`) === "on";
  }
  const parsed = MARKETING_SETTINGS_SCHEMA.safeParse({
    meta_pixel_id: formText(form, "meta_pixel_id"),
    meta_pixel_events: sanitizePixelEvents(events),
    ga_measurement_id: formText(form, "ga_measurement_id"),
  });
  if (!parsed.success) {
    const first = parsed.error.issues[0];
    return actionError(
      first?.message ?? "Check the marketing fields and try again.",
    );
  }
  const entries: [SettingKey, unknown][] = [
    ["meta_pixel_id", parsed.data.meta_pixel_id],
    ["meta_pixel_events", parsed.data.meta_pixel_events],
    ["ga_measurement_id", parsed.data.ga_measurement_id],
  ];
  for (const [key, value] of entries) {
    const saved = await setSetting(session.client, key, value);
    if (saved.error) return actionError(saved.error);
  }
  revalidatePath("/admin/marketing/promotions");
  revalidateStorefrontLayout();
  return actionOk("Marketing settings saved.");
}

/**
 * Save owner-only custom header/footer code. Enforced at three layers:
 * the settings area is owner-only, this action re-checks isOwner, and the
 * RPC requires an owner row in user_roles. Empty code clears the slot.
 * The code is stored verbatim and rendered on every storefront page, so
 * the UI carries a plain-language risk note and this action never
 * sanitises or "fixes" the input (that would silently change behaviour).
 */
export async function saveCustomCode(
  _prev: AdminActionResult | null,
  form: FormData,
): Promise<AdminActionResult> {
  "use server";
  const session = await requireStaff(areaRoles("settings"));
  if (!isOwner(session)) {
    return actionError("Only the owner can save custom code.");
  }
  const parsed = CUSTOM_CODE_SCHEMA.safeParse({
    custom_head_code: formText(form, "custom_head_code"),
    custom_body_code: formText(form, "custom_body_code"),
  });
  if (!parsed.success) {
    return actionError("Custom code must be at most 20,000 characters per slot.");
  }
  for (const key of ["custom_head_code", "custom_body_code"] as const) {
    const result = await session.client.rpc("admin_set_custom_code", {
      p_key: key,
      p_value: parsed.data[key],
    });
    if (result.error) {
      return actionError(
        toActionError(result.error, "Custom code could not be saved."),
      );
    }
  }
  revalidatePath("/admin/marketing/promotions");
  revalidateStorefrontLayout();
  return actionOk("Custom code saved. It runs on every storefront page.");
}

// ---------------------------------------------------------------------------
// Extended SEO (Admin Panel v2, item 11) + general display (item 12)
// ---------------------------------------------------------------------------

export async function saveSeoExtendedSettings(
  _prev: AdminActionResult | null,
  form: FormData,
): Promise<AdminActionResult> {
  "use server";
  const session = await requireStaff(areaRoles("settings"));
  const twitterCard = formText(form, "seo_twitter_card");
  const parsed = SEO_EXTENDED_SCHEMA.safeParse({
    seo_keywords: formText(form, "seo_keywords"),
    seo_og_title: formText(form, "seo_og_title"),
    seo_og_description: formText(form, "seo_og_description"),
    seo_og_image_url: formText(form, "seo_og_image_url"),
    seo_twitter_card:
      (TWITTER_CARDS as readonly string[]).includes(twitterCard)
        ? twitterCard
        : "summary_large_image",
    seo_canonical_base_url: formText(form, "seo_canonical_base_url"),
    seo_robots: {
      index: form.get("seo_robots_index") === "on",
      follow: form.get("seo_robots_follow") === "on",
    },
    seo_sitemap: {
      includeShop: form.get("seo_sitemap_shop") === "on",
      includeCategories: form.get("seo_sitemap_categories") === "on",
      includePolicies: form.get("seo_sitemap_policies") === "on",
      includeProducts: form.get("seo_sitemap_products") === "on",
    },
    google_search_console_verification: formText(
      form,
      "google_search_console_verification",
    ),
  });
  if (!parsed.success) {
    const first = parsed.error.issues[0];
    return actionError(
      first?.message ?? "Check the SEO fields and try again.",
    );
  }
  const entries: [SettingKey, unknown][] = [
    ["seo_keywords", parsed.data.seo_keywords],
    ["seo_og_title", parsed.data.seo_og_title],
    ["seo_og_description", parsed.data.seo_og_description],
    ["seo_og_image_url", parsed.data.seo_og_image_url],
    ["seo_twitter_card", parsed.data.seo_twitter_card],
    ["seo_canonical_base_url", parsed.data.seo_canonical_base_url],
    ["seo_robots", parsed.data.seo_robots],
    ["seo_sitemap", parsed.data.seo_sitemap],
    [
      "google_search_console_verification",
      parsed.data.google_search_console_verification,
    ],
  ];
  for (const [key, value] of entries) {
    const saved = await setSetting(session.client, key, value);
    if (saved.error) return actionError(saved.error);
  }
  revalidatePath("/admin/marketing/seo");
  revalidateStorefrontLayout();
  return actionOk("SEO settings saved.");
}

export async function saveGeneralDisplaySettings(
  _prev: AdminActionResult | null,
  form: FormData,
): Promise<AdminActionResult> {
  "use server";
  const session = await requireStaff(areaRoles("settings"));
  const threshold = parseLowStockThreshold(formText(form, "low_stock_threshold"));
  const parsed = GENERAL_DISPLAY_SCHEMA.safeParse({
    display_currency: formText(form, "display_currency"),
    display_timezone: formText(form, "display_timezone"),
    low_stock_threshold: threshold ?? -1,
  });
  if (!parsed.success) {
    return actionError("Enter a currency, a timezone and a threshold of 0–999.");
  }
  const entries: [SettingKey, unknown][] = [
    ["display_currency", parsed.data.display_currency],
    ["display_timezone", parsed.data.display_timezone],
    ["low_stock_threshold", parsed.data.low_stock_threshold],
  ];
  for (const [key, value] of entries) {
    const saved = await setSetting(session.client, key, value);
    if (saved.error) return actionError(saved.error);
  }
  revalidatePath("/admin/settings/general");
  return actionOk("General settings saved.");
}

/**
 * Delivery charges (admin findings group D, 2026-12-17). Owner-only:
 * settings.manage is held by the owner alone. The values are STORED
 * ONLY in store_settings — checkout still charges the live ৳50 inside
 * Barishal City / ৳140 outside from private.checkout_settings (migration
 * 20261121000200) and from the hard-coded storefront display
 * (src/config/commerce.ts) until Fahim approves wiring these stored
 * values live. Saving here never changes what a customer pays.
 * The keys need migration 20261217000200 in the admin_set_setting
 * allowlist; until it is applied the save fails honestly at the DB.
 */
export async function saveDeliverySettings(
  _prev: AdminActionResult | null,
  form: FormData,
): Promise<AdminActionResult> {
  "use server";
  const session = await requireStaff(areaRoles("settings"));
  const insideMinor = parseMoneyToMinor(
    formText(form, "delivery_inside_barishal_city"),
  );
  const outsideMinor = parseMoneyToMinor(
    formText(form, "delivery_outside_barishal_city"),
  );
  if (
    parseDeliveryChargeMinor(insideMinor) === null ||
    parseDeliveryChargeMinor(outsideMinor) === null
  ) {
    return actionError(
      "Enter both delivery charges in BDT, from ৳1.00 to ৳1000.00.",
    );
  }
  const entries: [SettingKey, unknown][] = [
    ["delivery_inside_barishal_city_minor", insideMinor],
    ["delivery_outside_barishal_city_minor", outsideMinor],
  ];
  for (const [key, value] of entries) {
    const saved = await setSetting(session.client, key, value);
    if (saved.error) return actionError(saved.error);
  }
  revalidatePath("/admin/settings/store");
  return actionOk(
    "Delivery charges saved (stored only). Checkout still charges ৳50 inside Barishal City and ৳140 outside until the live charges are wired to these values.",
  );
}
