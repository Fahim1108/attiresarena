import { z } from "zod";
import { homepageSections } from "@/config/homepage";
import type { HomepageSection } from "@/types";

/**
 * Admin-managed homepage section layout, stored as the `homepage_sections`
 * store setting (migration 20261206000200). Pure module: shared by the
 * admin form (client), the save action, the storefront homepage and tests.
 *
 * Stored shape: { version: 1, sections: [...] } in display order. Built-in
 * sections are referenced by id only — their titles/limits stay in
 * src/config/homepage.ts — while custom sections carry their own content.
 * Anything missing or malformed resolves to the code defaults, so the
 * homepage is unchanged until the client saves a layout.
 */

export const HOMEPAGE_SECTIONS_SETTING_KEY = "homepage_sections";
export const MAX_HOMEPAGE_SECTIONS = 30;
export const MAX_CUSTOM_SECTIONS = 10;
export const MAX_SECTION_PRODUCTS = 24;

const builtinIds = homepageSections.map((section) => section.id);
const builtinById = new Map(homepageSections.map((section) => [section.id, section]));

/**
 * Built-in sections the admin can hand-pick products for (New Arrivals /
 * Featured Picks). Every other built-in section keeps its automatic
 * content; its `productIds` must stay empty. The admin form renders the
 * product picker only for these ids.
 */
export const EDITABLE_BUILTIN_SECTION_IDS: ReadonlySet<string> = new Set([
  "new-arrivals",
  "featured",
]);

export function builtinSectionIsEditable(id: string): boolean {
  return EDITABLE_BUILTIN_SECTION_IDS.has(id);
}

const sectionId = z
  .string()
  .trim()
  .min(1)
  .max(80)
  .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, "Section id must be lowercase letters, numbers and hyphens.");

const linkHref = z
  .string()
  .trim()
  .max(500)
  .refine(
    (value) => value === "" || /^\/(?!\/)/.test(value) || /^https:\/\//.test(value),
    "Links must be a site path (starting with /) or an https:// URL.",
  );

export const BUILTIN_SECTION_SCHEMA = z.object({
  kind: z.literal("builtin"),
  id: sectionId,
  enabled: z.boolean(),
  /**
   * Admin-picked products for an editable built-in section, in pick order.
   * Empty (the default, and what old stored layouts parse to) means the
   * section keeps its automatic picks. Non-empty values are only valid
   * for the editable built-in ids (enforced in the superRefine below).
   */
  productIds: z.array(z.string().trim().min(1).max(80)).max(MAX_SECTION_PRODUCTS).default([]),
});

export const CUSTOM_PRODUCT_SECTION_SCHEMA = z.object({
  kind: z.literal("custom-products"),
  id: sectionId,
  enabled: z.boolean(),
  title: z.string().trim().min(1, "Give the section a title.").max(80),
  subtitle: z.string().trim().max(160).default(""),
  categorySlug: z
    .string()
    .trim()
    .max(80)
    .regex(/^([a-z0-9]+(-[a-z0-9]+)*)?$/, "Choose a category.")
    .default(""),
  productIds: z.array(z.string().trim().min(1).max(80)).max(MAX_SECTION_PRODUCTS).default([]),
  limit: z.number().int().min(1).max(12).default(8),
});

export const CUSTOM_TEXT_SECTION_SCHEMA = z.object({
  kind: z.literal("custom-text"),
  id: sectionId,
  enabled: z.boolean(),
  title: z.string().trim().min(1, "Give the section a title.").max(80),
  text: z.string().trim().max(600).default(""),
  buttonLabel: z.string().trim().max(40).default(""),
  buttonHref: linkHref.default(""),
});

export const HOMEPAGE_SECTION_ENTRY_SCHEMA = z.discriminatedUnion("kind", [
  BUILTIN_SECTION_SCHEMA,
  CUSTOM_PRODUCT_SECTION_SCHEMA,
  CUSTOM_TEXT_SECTION_SCHEMA,
]);

export type HomepageSectionEntry = z.infer<typeof HOMEPAGE_SECTION_ENTRY_SCHEMA>;
export type CustomProductSectionEntry = z.infer<typeof CUSTOM_PRODUCT_SECTION_SCHEMA>;
export type CustomTextSectionEntry = z.infer<typeof CUSTOM_TEXT_SECTION_SCHEMA>;

export const HOMEPAGE_SECTIONS_SCHEMA = z
  .object({
    version: z.literal(1),
    sections: z.array(HOMEPAGE_SECTION_ENTRY_SCHEMA).min(1).max(MAX_HOMEPAGE_SECTIONS),
  })
  .superRefine((value, ctx) => {
    const ids = value.sections.map((section) => section.id);
    if (new Set(ids).size !== ids.length) {
      ctx.addIssue({ code: "custom", message: "Each section can appear only once." });
    }
    const custom = value.sections.filter((section) => section.kind !== "builtin");
    if (custom.length > MAX_CUSTOM_SECTIONS) {
      ctx.addIssue({
        code: "custom",
        message: `At most ${MAX_CUSTOM_SECTIONS} custom sections are allowed.`,
      });
    }
    for (const section of value.sections) {
      if (section.kind === "builtin" && !builtinById.has(section.id)) {
        ctx.addIssue({ code: "custom", message: `Unknown homepage section: ${section.id}.` });
      }
      if (section.kind === "builtin" && section.productIds.length > 0 && !builtinSectionIsEditable(section.id)) {
        ctx.addIssue({
          code: "custom",
          message: `Only ${[...EDITABLE_BUILTIN_SECTION_IDS].map((id) => builtinSectionLabel(id)).join(" and ")} can have picked products.`,
        });
      }
      if (section.kind === "builtin" && new Set(section.productIds).size !== section.productIds.length) {
        ctx.addIssue({ code: "custom", message: "A product can be picked only once per section." });
      }
      if (section.kind !== "builtin" && builtinById.has(section.id)) {
        ctx.addIssue({ code: "custom", message: `Section id ${section.id} is already used.` });
      }
      if (
        section.kind === "custom-text" &&
        (section.buttonLabel === "") !== (section.buttonHref === "")
      ) {
        ctx.addIssue({
          code: "custom",
          message: "Give the button both a label and a link, or leave both empty.",
        });
      }
      if (section.kind === "custom-products" && new Set(section.productIds).size !== section.productIds.length) {
        ctx.addIssue({ code: "custom", message: "A product can be picked only once per section." });
      }
    }
  });

export type HomepageSectionsConfig = z.infer<typeof HOMEPAGE_SECTIONS_SCHEMA>;

/** The layout exactly as the homepage renders today. */
export function defaultHomepageSectionsConfig(): HomepageSectionsConfig {
  return {
    version: 1,
    sections: homepageSections.map((section) => ({
      kind: "builtin" as const,
      id: section.id,
      enabled: section.enabled,
      productIds: [],
    })),
  };
}

/**
 * Parse a stored value. Returns null when absent/malformed so callers fall
 * back to defaults. Built-in sections missing from a stored layout (added
 * to the code later) are appended with their default visibility.
 */
export function parseHomepageSectionsConfig(value: unknown): HomepageSectionsConfig | null {
  const parsed = HOMEPAGE_SECTIONS_SCHEMA.safeParse(value);
  if (!parsed.success) return null;
  const present = new Set(parsed.data.sections.map((section) => section.id));
  const missing = homepageSections
    .filter((section) => !present.has(section.id))
    .map((section) => ({ kind: "builtin" as const, id: section.id, enabled: section.enabled, productIds: [] as string[] }));
  const sections = [...parsed.data.sections, ...missing].slice(0, MAX_HOMEPAGE_SECTIONS);
  return { version: 1, sections };
}

/** Stored config or defaults — the admin form's starting point. */
export function homepageSectionsConfigOrDefault(value: unknown): HomepageSectionsConfig {
  return parseHomepageSectionsConfig(value) ?? defaultHomepageSectionsConfig();
}

/** Resolve a stored layout to renderable sections, in saved order. */
export function resolveHomepageSections(value: unknown): HomepageSection[] {
  const config = homepageSectionsConfigOrDefault(value);
  const resolved: HomepageSection[] = [];
  for (const entry of config.sections) {
    if (entry.kind === "builtin") {
      const base = builtinById.get(entry.id);
      if (!base) continue;
      // Admin picks replace the config's ids (including Featured Picks'
      // preview curation ids) and are flagged as picks, so the storefront
      // can tell them apart from automatic picks. Empty picks keep the
      // config exactly as-is, so old layouts and the design preview are
      // unchanged.
      resolved.push({
        ...base,
        enabled: entry.enabled,
        ...(entry.productIds.length > 0
          ? { productIds: entry.productIds, pickedProductIds: entry.productIds }
          : {}),
      });
    } else if (entry.kind === "custom-products") {
      resolved.push({
        id: entry.id,
        type: "custom-products",
        adminLabel: entry.title,
        enabled: entry.enabled,
        title: entry.title,
        subtitle: entry.subtitle || undefined,
        categorySlug: entry.categorySlug || undefined,
        productIds: entry.productIds,
        limit: entry.limit,
        cta: entry.categorySlug
          ? { label: "View All", href: `/category/${entry.categorySlug}` }
          : undefined,
      });
    } else {
      resolved.push({
        id: entry.id,
        type: "custom-text",
        adminLabel: entry.title,
        enabled: entry.enabled,
        title: entry.title,
        text: entry.text || undefined,
        cta:
          entry.buttonLabel && entry.buttonHref
            ? { label: entry.buttonLabel, href: entry.buttonHref }
            : undefined,
      });
    }
  }
  return resolved;
}

export function isBuiltinSectionId(id: string): boolean {
  return builtinById.has(id);
}

export function builtinSectionLabel(id: string): string {
  return builtinById.get(id)?.adminLabel ?? id;
}

/** Built-in sections that may render nothing even when enabled (no content yet). */
export const EMPTY_PRONE_BUILTIN_IDS: ReadonlySet<string> = new Set([
  "trending",
  "complete-look",
  "most-popular",
  "best-sellers",
]);

export { builtinIds as BUILTIN_SECTION_IDS };
