import { Fragment } from "react";
import { ShirtStyles } from "./ShirtStyles";
import { ShopBySize } from "./ShopBySize";
import { primaryCategoryGroups } from "@/lib/category-hierarchy";
import { HomepageProductRail } from "./HomepageProductRail";
import { ProductGrid } from "@/components/product/ProductGrid";
import { resolveLook, resolvePickedProducts, selectHomepageCollections, type MerchandisingCandidate } from "@/lib/merchandising";
import styles from "./MerchandisingSection.module.css";
import { Reveal, SectionHeading, SmartImage } from "@/components/ui";
import type { Brand, Category, HomepageSection, Product, StorefrontSettings } from "@/types";
import { HomeCategories } from "./HomeBrowse";
import { Hero } from "./Hero";
import { NewsletterSection } from "./NewsletterSection";
import { PromoBanners } from "./PromoBanners";
import { ValueProps } from "./ValueProps";
import { WidgetCountdown } from "./WidgetCountdown";
import {
  placedWidgets,
  type Widget,
} from "@/lib/admin/reference-adapt";

export interface HomepageData {
  candidates?: MerchandisingCandidate[];
  reviewProducts?: Product[];
  sizingProducts?: Product[];
  categories: Category[];
  brands: Brand[];
  newArrivals: Product[];
  featured: Product[];
  bestSellers: Product[];
}

/** Major editorial sections get a one-time scroll reveal; individual product cards never animate in. */
const REVEAL_SECTIONS = new Set<HomepageSection["type"]>(["categories", "brands", "new-arrivals", "featured", "trending", "complete-look", "most-popular", "promo-banners", "best-sellers", "newsletter", "custom-products", "custom-text"]);

type HomepageSettings = Pick<StorefrontSettings, "homepage" | "hero" | "promoBanners" | "valueProps" | "footer" | "theme" | "logo">;

/**
 * Renders homepage sections in the configured order. Used by the real homepage
 * (server) and by the Appearance Editor preview (client) so both stay identical.
 *
 * Widgets: active homepage widgets render after their placement section.
 * `widgets` must already be filtered to active, unexpired widgets (the
 * storefront reader does this). When `widgets` is empty (the default,
 * and the Appearance Editor preview), no extra nodes are added and the
 * output is byte-identical to before.
 */
export function HomepageView({ settings, data, widgets = [] }: { settings: HomepageSettings; data: HomepageData; widgets?: Widget[] }) {
  // Uncapped: each rail gets its whole ranked pool — the rail itself
  // paginates (Fahim, 2026-12-13), so products past the old 8-item cap
  // are reachable on the homepage instead of hidden behind "View All".
  const selected = selectHomepageCollections(settings.homepage, data.candidates ?? [], { uncapped: true });
  // New Arrivals / Featured Picks with admin-picked products show those
  // picks, in pick order, instead of the automatic collection. Anything
  // already shown by an earlier section is skipped, the same dedup the
  // automatic rails apply — so a product never appears twice on the page.
  // With no picks, the automatic collection stands exactly as before.
  // (Explicit review curation uses real imported photos; never fabricate
  // publication dates.)
  const shownIds = new Set<string>();
  for (const section of settings.homepage) {
    if (section.type !== "new-arrivals" && section.type !== "featured") continue;
    if (section.pickedProductIds?.length) {
      const products = resolvePickedProducts(
        section.pickedProductIds,
        data.candidates ?? [],
        24,
        shownIds,
      );
      selected.set(section.id, products);
      products.forEach((product) => shownIds.add(product.id));
      continue;
    }
    const products = section.type === "new-arrivals" ? data.newArrivals : data.featured;
    if (products?.length) {
      selected.set(section.id, products);
      products.forEach((product) => shownIds.add(product.id));
    }
  }
  // Custom product sections (admin Content → Homepage): picked products in
  // pick order, else the chosen category (incl. its sub-categories), else
  // the whole catalogue. An empty result drops the section below, so an
  // enabled-but-empty section never renders a shell.
  for (const section of settings.homepage) {
    if (section.type !== "custom-products" || !section.enabled) continue;
    const pool = data.sizingProducts?.length
      ? data.sizingProducts
      : (data.candidates ?? []).map((candidate) => candidate.product);
    let picked: Product[];
    if (section.productIds?.length) {
      const byId = new Map(pool.map((product) => [product.id, product]));
      picked = section.productIds
        .map((id) => byId.get(id))
        .filter((product): product is Product => Boolean(product));
    } else if (section.categorySlug) {
      const category = data.categories.find((item) => item.slug === section.categorySlug);
      const ids = new Set<string>(
        category
          ? [category.id, ...data.categories.filter((item) => item.parentId === category.id).map((item) => item.id)]
          : [],
      );
      picked = pool.filter(
        (product) => ids.has(product.categoryId) || (product.secondaryCategoryId ? ids.has(product.secondaryCategoryId) : false),
      );
    } else {
      picked = pool;
    }
    selected.set(section.id, picked);
  }
  // Enabled-but-empty sections never render a shell: product rails with no
  // products, categories/sizes with no data, promo banners with no banners.
  const sections = settings.homepage.filter(s => s.enabled && s.type !== "brands" && (!selected.has(s.id) || selected.get(s.id)!.length > 0) && (s.type !== "complete-look" || s.looks?.some(look => resolveLook(look, data.candidates ?? []).length)) && (s.type !== "categories" || data.categories.length > 0) && (s.type !== "sizes" || (data.sizingProducts?.length ?? data.candidates?.length ?? 0) > 0) && (s.type !== "promo-banners" || settings.promoBanners.length > 0));
  return (
    <div className="space-y-5 pb-4 has-[>[data-section=value-props]:last-child]:-mb-10 has-[>[data-section=value-props]:last-child]:pb-0 sm:space-y-6 [&>*:nth-child(n+5)]:mt-10 sm:[&>*:nth-child(n+5)]:mt-8">
      {sections
        .map((section) => (
          <Fragment key={section.id}>
            <div data-section={section.type} className={section.type === "value-props" ? "hidden sm:block" : undefined}>
              {REVEAL_SECTIONS.has(section.type) ? (
                <Reveal>
                  <SectionRenderer section={section} settings={settings} data={data} products={selected.get(section.id) ?? []} />
                </Reveal>
              ) : (
                <SectionRenderer section={section} settings={settings} data={data} products={selected.get(section.id) ?? []} />
              )}
            </div>
            {placedWidgets(widgets, section.type).map((widget) => (
              <WidgetCountdown key={widget.id} widget={widget} />
            ))}
          </Fragment>
        ))}
    </div>
  );
}

function SectionRenderer({ section, settings, data, products }: { section: HomepageSection; settings: HomepageSettings; data: HomepageData; products: Product[] }) {
  const title = section.title ?? section.adminLabel;
  switch (section.type) {
    case "hero":
      return <Hero hero={settings.hero} uppercase={settings.theme.typography.headingUppercaseHero} logoSrc={settings.logo.primary} />;
    case "value-props":
      // Hidden on phones to match the mobile mockup (hero → Categories/Brands).
      return <ValueProps items={settings.valueProps} />;
    case "categories":
      return (
        <section className="container" aria-label="Shop by Categories">
          <h2 className="mb-3 font-display text-[22px] font-semibold text-ink sm:text-[26px]">Shop by Categories</h2>
          {/* Hierarchy (owner decision 2026-12-18): every primary
              category here with its photo, no hover overlay (owner
              removed it 2026-12-04). The six shirt types
              (Casual/Formal/Denim/Solid/Print/Check) ARE primary
              tiles now; Shirts as a parent is retired. */}
          <HomeCategories groups={primaryCategoryGroups(data.categories)} />
          <ShirtStyles products={(data.candidates ?? []).map(c=>c.product)} />
        </section>
      );
    case "sizes":
      return <ShopBySize products={data.sizingProducts ?? (data.candidates ?? []).filter(c=>c.status==='published').map(c=>c.product)}/>;
    case "new-arrivals":
    case "featured":
    case "trending":
    case "most-popular":
    case "best-sellers":
      // Paginated rail (Fahim, 2026-12-13): page numbers 1, 2, 3 below
      // the grid, no "View All" link — the section's limit is now the
      // page size, so page 1 is exactly the rail the homepage showed
      // before and the rest is one tap away on the same page.
      return (
        <section className="container" aria-label={title}>
          <SectionHeading title={title} subtitle={section.subtitle} />
          <HomepageProductRail products={products} brands={data.brands} pageSize={section.limit ?? 8} sectionId={section.id} />
        </section>
      );
    case "complete-look":
      return (
        <section className="container" aria-label={title}>
          <SectionHeading title={title} subtitle={section.subtitle} cta={section.cta} />
          <div className="space-y-8">
            {section.looks?.map(look => {
              const items = resolveLook(look, data.candidates ?? []);
              return items.length ? (
                <article key={look.id} className={styles.look} aria-label={look.title}>
                  <div className={styles.lookPhoto}>
                    <SmartImage src={look.image.src} alt={look.image.alt} fill sizes="(min-width: 768px) 45vw, 100vw" className="object-cover" />
                  </div>
                  <div>
                    <h3 className="mb-4 font-display text-2xl">{look.title}</h3>
                    <ProductGrid products={items} brands={data.brands} columns={4} className="!grid-cols-2" priorityCount={0} />
                  </div>
                </article>
              ) : null;
            })}
          </div>
        </section>
      );
    case "custom-products":
      return (
        <section className="container" aria-label={title}>
          <SectionHeading title={title} subtitle={section.subtitle} />
          <HomepageProductRail products={products} brands={data.brands} pageSize={section.limit ?? 8} sectionId={section.id} />
        </section>
      );
    case "custom-text":
      return (
        <section className="container" aria-label={title}>
          <div className="rounded-card border border-line bg-white px-6 py-10 text-center sm:px-12">
            <h2 className="font-display text-[22px] font-semibold text-ink sm:text-[26px]">{title}</h2>
            {section.text ? (
              <p className="mx-auto mt-3 max-w-xl whitespace-pre-line text-sm leading-6 text-ink-muted">{section.text}</p>
            ) : null}
            {section.cta ? (
              <a
                href={section.cta.href}
                className="mt-6 inline-flex min-h-11 items-center rounded-control bg-primary px-6 text-sm font-semibold text-white"
              >
                {section.cta.label}
              </a>
            ) : null}
          </div>
        </section>
      );
    case "promo-banners":
      return <PromoBanners banners={settings.promoBanners} />;
    case "newsletter":
      return <NewsletterSection title={settings.footer.newsletter.title} description={settings.footer.newsletter.description} />;
    default:
      return null;
  }
}
