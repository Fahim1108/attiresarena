import { ChevronRight } from "lucide-react";
import Link from "next/link";
import { BrandWordmark } from "@/components/brand/BrandCard";
import { SmartImage } from "@/components/ui";
import type { PrimaryCategoryGroup } from "@/lib/category-hierarchy";
import type { Brand } from "@/types";
import styles from "./HomeBrowse.module.css";

/**
 * Shop by Categories: every primary category with its photo (owner
 * request 2026-12-04). Hovering a tile (or keyboard-focusing into
 * it) reveals its secondary category names as links; on touch
 * devices the tile itself opens the primary page, where the same
 * secondaries are listed. A primary with no stored photo falls
 * back to the placeholder artwork instead of a broken image.
 */
export function HomeCategories({ groups }: { groups: PrimaryCategoryGroup[] }) {
  return (
    <ul className={styles.categories}>
      {groups.map(({ primary: category, secondaries }) => {
        const image = category.thumbnail ?? category.image;
        const src = image?.src ? image.src : "/images/categories/shirts.svg";
        return (
          <li key={category.id} className={styles.categoryItem}>
            <div className={styles.category}>
              <Link href={`/category/${category.slug}`} className={styles.categoryLink}>
                <span className={styles.photo}>
                  {/* alt="" is intentional: the link's visible caption names the category, so a descriptive alt would be announced redundantly. */}
                  <SmartImage src={src} alt="" fill sizes="(min-width: 768px) 16vw, 33vw" className="object-cover" />
                </span>
                <span className={styles.caption}>
                  {category.name}
                  <span className={styles.arrow}><ChevronRight size={13} aria-hidden /></span>
                </span>
              </Link>
              {secondaries.length > 0 && (
                <ul className={styles.secondaries} aria-label={`${category.name} categories`}>
                  {secondaries.map((secondary) => (
                    <li key={secondary.id}>
                      <Link href={`/category/${secondary.slug}`} className={styles.secondaryLink}>
                        {secondary.name}
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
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
          <Link href={`/brand/${brand.slug}`} aria-label={brand.name} className={styles.brand}>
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
