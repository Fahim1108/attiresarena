import { ChevronRight } from "lucide-react";
import Link from "next/link";
import { BrandWordmark } from "@/components/brand/BrandCard";
import { SmartImage } from "@/components/ui";
import type { PrimaryCategoryGroup } from "@/lib/category-hierarchy";
import type { Brand } from "@/types";
import styles from "./HomeBrowse.module.css";

/**
 * Shop by Categories: every primary category with its photo (owner
 * request 2026-12-04). No hover overlay on the tile (owner removed
 * it 2026-12-04) — clicking a tile opens the primary page, where
 * its secondaries are listed; the hamburger menu also expands to
 * show them. A primary with no stored photo falls back to the
 * placeholder artwork instead of a broken image.
 */
export function HomeCategories({ groups }: { groups: PrimaryCategoryGroup[] }) {
  return (
    <ul className={styles.categories}>
      {groups.map(({ primary: category }) => {
        const image = category.thumbnail ?? category.image;
        const src = image?.src ? image.src : "/images/categories/shirts.svg";
        return (
          <li key={category.id}>
            <div className={styles.category}>
              <Link prefetch={false} href={`/category/${category.slug}`} className={styles.categoryLink}>
                <span className={styles.photo}>
                  {/* alt="" is intentional: the link's visible caption names the category, so a descriptive alt would be announced redundantly. */}
                  <SmartImage src={src} alt="" fill sizes="(min-width: 768px) 16vw, 33vw" className="object-cover" />
                </span>
                <span className={styles.caption}>
                  {category.name}
                  <span className={styles.arrow}><ChevronRight size={13} aria-hidden /></span>
                </span>
              </Link>
            </div>
          </li>
        );
      })}
    </ul>
  );
}

export function HomeBrands({ brands }: { brands: Brand[] }) {
  return (
    <ul className={styles.brands}>
      {brands.slice(0, 10).map((brand) => (
        <li key={brand.id}>
          <Link prefetch={false} href={`/brand/${brand.slug}`} aria-label={brand.name} className={styles.brand}>
            {brand.logo ? (
              <span className={styles.brandLogo}>
                <SmartImage src={brand.logo.src} alt={brand.name} fill sizes="(min-width: 768px) 18vw, 30vw" className="object-contain" />
              </span>
            ) : (
              <BrandWordmark brand={brand} compact className={styles.wordmark} />
            )}
          </Link>
        </li>
      ))}
    </ul>
  );
}
