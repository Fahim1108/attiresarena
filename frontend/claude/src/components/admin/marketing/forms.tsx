"use client";

import { useActionState, useState } from "react";
import { StatusBadge } from "@/components/admin/ui";
import { FormMessage, SubmitButton } from "@/components/admin/ui-client";
import type { AdminActionResult } from "@/lib/admin/authorization";
import { robotsPreview } from "@/lib/admin/reference-adapt";
import {
  PIXEL_EVENTS,
  SEO_PAGE_SLUGS,
  parsePixelEvents,
  parseSeoRobots,
  parseSeoSitemap,
  settingString,
  type PixelEventName,
  type StoreSettingsMap,
} from "@/lib/admin/settings-shared";
import styles from "@/components/admin/admin-v2-forms.module.css";

type FormAction = (
  prev: AdminActionResult | null,
  form: FormData,
) => Promise<AdminActionResult>;

const PAGE_LABELS: Record<string, string> = {
  home: "Home",
  shop: "Shop",
  about: "About",
  contact: "Contact",
};

/** Plain-language meaning of each Pixel event, and whether it fires today. */
const PIXEL_EVENT_DESCRIPTIONS: Record<
  PixelEventName,
  { description: string; live: boolean }
> = {
  PageView: {
    description: "Someone opens any page on the store.",
    live: true,
  },
  ViewContent: {
    description: "Someone opens a product page.",
    live: false,
  },
  AddToCart: {
    description: "Someone adds a product to the cart.",
    live: false,
  },
  InitiateCheckout: {
    description: "Someone starts checkout.",
    live: false,
  },
  Purchase: {
    description: "Someone completes an order.",
    live: false,
  },
};

function overrideValue(
  settings: StoreSettingsMap,
  slug: string,
  field: "title" | "description",
): string {
  const raw = settings["seo_page_overrides"];
  if (typeof raw !== "object" || raw === null) return "";
  const page = (raw as Record<string, unknown>)[slug];
  if (typeof page !== "object" || page === null) return "";
  const value = (page as Record<string, unknown>)[field];
  return typeof value === "string" ? value : "";
}

export function SeoSettingsForm({
  action,
  settings,
}: {
  action: FormAction;
  settings: StoreSettingsMap;
}) {
  const [state, formAction] = useActionState(action, null);
  return (
    <form action={formAction}>
      <FormMessage state={state} />
      <div className="aa-form-grid">
        <div className="aa-field">
          <label htmlFor="seo-default-title">Default title</label>
          <input
            id="seo-default-title"
            name="seo_default_title"
            defaultValue={settingString(settings, "seo_default_title")}
            maxLength={200}
          />
        </div>
        <div className="aa-field">
          <label htmlFor="seo-default-description">Default description</label>
          <input
            id="seo-default-description"
            name="seo_default_description"
            defaultValue={settingString(settings, "seo_default_description")}
            maxLength={500}
          />
        </div>
        {SEO_PAGE_SLUGS.map((slug) => (
          <div className="aa-field aa-field--full" key={slug}>
            <h3 style={{ marginBottom: 0 }}>{PAGE_LABELS[slug]} page</h3>
            <div className="aa-form-grid">
              <div className="aa-field">
                <label htmlFor={`seo-${slug}-title`}>Title override</label>
                <input
                  id={`seo-${slug}-title`}
                  name={`seo_${slug}_title`}
                  defaultValue={overrideValue(settings, slug, "title")}
                  maxLength={200}
                />
              </div>
              <div className="aa-field">
                <label htmlFor={`seo-${slug}-description`}>Description override</label>
                <input
                  id={`seo-${slug}-description`}
                  name={`seo_${slug}_description`}
                  defaultValue={overrideValue(settings, slug, "description")}
                  maxLength={500}
                />
              </div>
            </div>
            <p className="aa-hint">Empty = default.</p>
          </div>
        ))}
      </div>
      <div className="aa-form-actions">
        <SubmitButton>Save SEO settings</SubmitButton>
      </div>
    </form>
  );
}

/**
 * Extended SEO: keywords, Open Graph, Twitter card, canonical URL, robots
 * and sitemap toggles. Saved values apply to page metadata on the next
 * page load, except the sitemap toggles (no sitemap exists yet) and the
 * per-page overrides above (need per-page metadata wiring).
 */
export function SeoExtendedForm({
  action,
  settings,
}: {
  action: FormAction;
  settings: StoreSettingsMap;
}) {
  const [state, formAction] = useActionState(action, null);
  const [robots, setRobots] = useState(
    () =>
      parseSeoRobots(settings["seo_robots"]) ?? {
        index: false,
        follow: false,
      },
  );
  const preview = robotsPreview(robots);
  const sitemap = parseSeoSitemap(settings["seo_sitemap"]) ?? {
    includeShop: false,
    includeCategories: false,
    includePolicies: false,
    includeProducts: false,
  };
  const twitterCard = settingString(settings, "seo_twitter_card");
  return (
    <form action={formAction}>
      <FormMessage state={state} />
      <div className="aa-form-grid">
        <div className="aa-field aa-field--full">
          <label htmlFor="seo-keywords">Keywords</label>
          <input
            id="seo-keywords"
            name="seo_keywords"
            autoComplete="off"
            defaultValue={settingString(settings, "seo_keywords")}
            maxLength={500}
            placeholder="thrift shirts, menswear, Dhaka…"
          />
          <p className="aa-hint">Separate with commas.</p>
        </div>
        <div className="aa-field">
          <label htmlFor="seo-og-title">Sharing title (Open Graph)</label>
          <input
            id="seo-og-title"
            name="seo_og_title"
            autoComplete="off"
            defaultValue={settingString(settings, "seo_og_title")}
            maxLength={200}
          />
        </div>
        <div className="aa-field">
          <label htmlFor="seo-og-description">Sharing description (Open Graph)</label>
          <input
            id="seo-og-description"
            name="seo_og_description"
            autoComplete="off"
            defaultValue={settingString(settings, "seo_og_description")}
            maxLength={500}
          />
        </div>
        <div className="aa-field aa-field--full">
          <label htmlFor="seo-og-image">Sharing image URL (Open Graph)</label>
          <input
            id="seo-og-image"
            name="seo_og_image_url"
            inputMode="url"
            spellCheck={false}
            autoComplete="off"
            defaultValue={settingString(settings, "seo_og_image_url")}
            maxLength={500}
            placeholder="https://…"
          />
          <p className="aa-hint">
            Use a public image link.
          </p>
        </div>
        <div className="aa-field">
          <label htmlFor="seo-twitter-card">Twitter card type</label>
          <select
            id="seo-twitter-card"
            name="seo_twitter_card"
            defaultValue={
              twitterCard === "summary" ? "summary" : "summary_large_image"
            }
          >
            <option value="summary_large_image">Large image</option>
            <option value="summary">Summary</option>
          </select>
          <p className="aa-hint">
            Twitter preview size.
          </p>
        </div>
        <div className="aa-field">
          <label htmlFor="seo-canonical">Canonical base URL</label>
          <input
            id="seo-canonical"
            name="seo_canonical_base_url"
            inputMode="url"
            spellCheck={false}
            autoComplete="off"
            defaultValue={settingString(settings, "seo_canonical_base_url")}
            maxLength={500}
            placeholder="https://attiresarena.com…"
          />
          <p className="aa-hint">
            Empty = store address.
          </p>
        </div>
      </div>
      <h3 className={styles.groupTitle} style={{ marginTop: "1rem" }}>
        Robots &amp; Sitemap
      </h3>
      <fieldset className={styles.group} style={{ marginTop: "0.5rem" }}>
        <legend className={styles.groupTitle}>Search engine robots</legend>
        <div className={styles.checkList}>
          <label>
            <input
              type="checkbox"
              name="seo_robots_index"
              checked={robots.index}
              onChange={(event) =>
                setRobots((current) => ({ ...current, index: event.target.checked }))
              }
            />
            <span>Allow search engines to index the store</span>
          </label>
          <label>
            <input
              type="checkbox"
              name="seo_robots_follow"
              checked={robots.follow}
              onChange={(event) =>
                setRobots((current) => ({ ...current, follow: event.target.checked }))
              }
            />
            <span>Allow search engines to follow links</span>
          </label>
        </div>
        <p className={styles.groupNote}>
          Off = hidden from Google.
        </p>
        <div className={styles.groupNote} aria-label="Robots preview">
          <p>
            Preview — meta robots: <code>{preview.metaRobots}</code>
          </p>
          <pre style={{ whiteSpace: "pre-wrap", margin: "0.25rem 0 0" }}>
            {preview.robotsTxt}
          </pre>
          <p style={{ marginTop: "0.25rem" }}>
            Preview only.
          </p>
        </div>
      </fieldset>
      <fieldset className={styles.group} style={{ marginTop: "0.75rem" }}>
        <legend className={styles.groupTitle}>Sitemap</legend>
        <div className={styles.checkList}>
          <label>
            <input
              type="checkbox"
              name="seo_sitemap_shop"
              defaultChecked={sitemap.includeShop}
            />
            <span>Include the shop page</span>
          </label>
          <label>
            <input
              type="checkbox"
              name="seo_sitemap_categories"
              defaultChecked={sitemap.includeCategories}
            />
            <span>Include category pages</span>
          </label>
          <label>
            <input
              type="checkbox"
              name="seo_sitemap_policies"
              defaultChecked={sitemap.includePolicies}
            />
            <span>Include policy pages</span>
          </label>
          <label>
            <input
              type="checkbox"
              name="seo_sitemap_products"
              defaultChecked={sitemap.includeProducts}
            />
            <span>Include product pages</span>
          </label>
        </div>
        <p className={styles.groupNote}>
          Choose sitemap pages.
        </p>
      </fieldset>
      <fieldset className={styles.group} style={{ marginTop: "0.75rem" }}>
        <legend className={styles.groupTitle}>Search Console verification</legend>
        <div className="aa-field">
          <label htmlFor="seo-gsc-verification">Google Search Console verification token</label>
          <input
            id="seo-gsc-verification"
            name="google_search_console_verification"
            spellCheck={false}
            autoComplete="off"
            defaultValue={settingString(settings, "google_search_console_verification")}
            maxLength={500}
            placeholder="Paste the token from Google Search Console…"
          />
          <p className="aa-hint">
            Paste the Google code.
          </p>
        </div>
      </fieldset>
      <div className="aa-form-actions">
        <SubmitButton>Save extended SEO settings</SubmitButton>
      </div>
    </form>
  );
}

/**
 * Meta Pixel and Google Analytics configuration. Tracking
 * scripts load only when their ID is saved; with no ID saved, no
 * third-party tracking code loads at all. SMS is not connected:
 * no provider is set up and no message is sent from this panel,
 * so the SMS fields were removed rather than left to imply a
 * working feature.
 */
export function MarketingSettingsForm({
  action,
  settings,
}: {
  action: FormAction;
  settings: StoreSettingsMap;
}) {
  const [state, formAction] = useActionState(action, null);
  const pixelId = settingString(settings, "meta_pixel_id");
  const gaId = settingString(settings, "ga_measurement_id");
  const events = parsePixelEvents(settings["meta_pixel_events"]) ?? {
    PageView: true,
    ViewContent: false,
    AddToCart: false,
    InitiateCheckout: false,
    Purchase: false,
  };
  return (
    <form action={formAction}>
      <FormMessage state={state} />
      <section
        className={styles.panel}
        aria-labelledby="marketing-pixel-heading"
      >
        <div className={styles.panelHeader}>
          <h3 id="marketing-pixel-heading" className={styles.panelTitle}>
            Meta Pixel
          </h3>
          {pixelId ? (
            <StatusBadge tone="success">Configured</StatusBadge>
          ) : (
            <StatusBadge tone="neutral">Not configured</StatusBadge>
          )}
        </div>
        <p className={styles.panelNote}>
          {pixelId
            ? "Pixel is on."
            : "Pixel is off."}
        </p>
        <div className="aa-form-grid">
          <div className="aa-field">
            <label htmlFor="meta-pixel-id">Meta Pixel ID</label>
            <input
              id="meta-pixel-id"
              name="meta_pixel_id"
              inputMode="numeric"
              spellCheck={false}
              autoComplete="off"
              defaultValue={pixelId}
              maxLength={20}
              placeholder="123456789012345…"
            />
            <p className="aa-hint">
              Numbers only.
            </p>
          </div>
        </div>
        <fieldset className={styles.group} style={{ marginTop: "0.75rem" }}>
          <legend className={styles.groupTitle}>Pixel events</legend>
          <div className={styles.checkList}>
            {PIXEL_EVENTS.map((event) => {
              const info = PIXEL_EVENT_DESCRIPTIONS[event];
              return (
                <label key={event} className={styles.eventRow}>
                  <input
                    type="checkbox"
                    name={`pixel_${event}`}
                    defaultChecked={events[event]}
                    disabled={!info.live}
                    title={
                      info.live
                        ? undefined
                        : "This event is not wired yet — it cannot be turned on."
                    }
                  />
                  <span>
                    <strong>{event}</strong>
                    <span className={styles.eventDesc}>
                      {info.description}{" "}
                      {info.live
                        ? "Working."
                        : "Not working yet."}
                    </span>
                  </span>
                </label>
              );
            })}
          </div>
          <p className={styles.groupNote}>
            Only PageView is live. The other events cannot be turned on yet.
          </p>
        </fieldset>
      </section>
      <section
        className={styles.panel}
        aria-labelledby="marketing-ga-heading"
      >
        <div className={styles.panelHeader}>
          <h3 id="marketing-ga-heading" className={styles.panelTitle}>
            Google Analytics
          </h3>
          {gaId ? (
            <StatusBadge tone="success">Configured</StatusBadge>
          ) : (
            <StatusBadge tone="neutral">Not configured</StatusBadge>
          )}
        </div>
        <p className={styles.panelNote}>
          {gaId
            ? "Analytics is on."
            : "Analytics is off."}
        </p>
        <div className="aa-form-grid">
          <div className="aa-field">
            <label htmlFor="ga-measurement-id">Measurement ID</label>
            <input
              id="ga-measurement-id"
              name="ga_measurement_id"
              spellCheck={false}
              autoComplete="off"
              defaultValue={gaId}
              maxLength={24}
              placeholder="G-XXXXXXXXXX…"
            />
            <p className="aa-hint">
              Starts with G-.
            </p>
          </div>
        </div>
      </section>
      <p className="aa-hint" role="note">
        SMS is not set up.
      </p>
      <p className="aa-hint" style={{ marginTop: "0.25rem" }}>
        Changes apply after save.
      </p>
      <div className="aa-form-actions">
        <SubmitButton>Save marketing settings</SubmitButton>
      </div>
    </form>
  );
}

/**
 * Owner-only custom header/footer code. The risk note is part of the form,
 * in plain language: the code runs on every page and can break the site.
 */
export function CustomCodeForm({
  action,
  settings,
}: {
  action: FormAction;
  settings: StoreSettingsMap;
}) {
  const [state, formAction] = useActionState(action, null);
  return (
    <form action={formAction}>
      <FormMessage state={state} />
      <div className={styles.riskNote} role="note">
        <strong>Careful.</strong> Wrong code can break the site. Never paste passwords or secret keys.
      </div>
      <div className="aa-form-grid">
        <div className="aa-field aa-field--full">
          <label htmlFor="custom-head-code">Header code (top of every page)</label>
          <textarea
            id="custom-head-code"
            name="custom_head_code"
            className={styles.codeInput}
            spellCheck={false}
            autoComplete="off"
            defaultValue={settingString(settings, "custom_head_code")}
            maxLength={20000}
            rows={7}
            placeholder="<!-- Header code… -->"
          />
          <p className="aa-hint">
            Runs at the top of every page. For scripts and tracking code.
          </p>
        </div>
        <div className="aa-field aa-field--full">
          <label htmlFor="custom-body-code">Footer code (end of every page)</label>
          <textarea
            id="custom-body-code"
            name="custom_body_code"
            className={styles.codeInput}
            spellCheck={false}
            autoComplete="off"
            defaultValue={settingString(settings, "custom_body_code")}
            maxLength={20000}
            rows={7}
            placeholder="<!-- Footer code… -->"
          />
          <p className="aa-hint">
            Runs at the end of every page, after the store content.
          </p>
        </div>
      </div>
      <div className="aa-form-actions">
        <SubmitButton>Save custom code</SubmitButton>
      </div>
    </form>
  );
}
