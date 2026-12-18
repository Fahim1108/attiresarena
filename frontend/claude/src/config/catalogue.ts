// Navigation taxonomy, not a representation of stocked inventory.
import type { Category } from "@/types";

export const storeCategories: Category[] = [
  // The six shirt types are MAIN categories (owner decision
  // 2026-12-18: the Shirts parent is retired; the types are main
  // categories named without "shirt"). They are static config on
  // purpose: the tiles on /categories and the Shop by Categories
  // section used to exist only when the anon categories read
  // returned usable DB rows, so any silent read/parse failure
  // dropped them at once (Preview 2026-11-21: no chips, 20
  // products listed). With static rows the tiles always render;
  // when DB rows exist, mergeDbCategories overrides name/photo/
  // SEO and keeps the DB uuid as id so admin products keep
  // matching (see store-settings.ts). Slugs never change, so every
  // existing /category/<slug> URL keeps working.
  { id: "cat-casual-shirt", slug: "casual-shirt", name: "Casual", description: "Everyday casual shirts.", image: { src: "/images/categories/shirts.svg", alt: "Casual shirt" }, thumbnail: { src: "/images/mockup/category-shirts-check.svg", alt: "Check shirts in white and maroon" }, sortOrder: 1 },
  { id: "cat-formal-shirt", slug: "formal-shirt", name: "Formal", description: "Formal shirts for work and occasions.", image: { src: "/images/categories/shirts.svg", alt: "Formal shirt" }, thumbnail: { src: "/images/mockup/category-shirts-check.svg", alt: "Check shirts in white and maroon" }, sortOrder: 2 },
  { id: "cat-denim-shirt", slug: "denim-shirt", name: "Denim", description: "Denim shirts for everyday wear.", image: { src: "/images/categories/shirts.svg", alt: "Denim shirt" }, thumbnail: { src: "/images/mockup/category-shirts-check.svg", alt: "Check shirts in white and maroon" }, sortOrder: 3 },
  { id: "cat-solid-shirt", slug: "solid-shirt", name: "Solid", description: "Solid shirts for everyday wear.", image: { src: "/images/categories/shirts.svg", alt: "Solid shirt" }, thumbnail: { src: "/images/mockup/category-shirts-check.svg", alt: "Check shirts in white and maroon" }, sortOrder: 4 },
  { id: "cat-print-shirt", slug: "print-shirt", name: "Print", description: "Printed shirts for everyday wear.", image: { src: "/images/categories/shirts.svg", alt: "Print shirt" }, thumbnail: { src: "/images/mockup/category-shirts-check.svg", alt: "Check shirts in white and maroon" }, sortOrder: 5 },
  { id: "cat-check-shirt", slug: "check-shirt", name: "Check", description: "Check-pattern shirts.", image: { src: "/images/categories/shirts.svg", alt: "Check shirt" }, thumbnail: { src: "/images/mockup/category-shirts-check.svg", alt: "Check shirts in white and maroon" }, sortOrder: 6 },
  { id: "cat-pants", slug: "pants", name: "Pants", description: "Chinos, relaxed trousers, denim and cargos for every day.", image: { src: "/images/categories/pants.svg", alt: "Khaki chinos" }, thumbnail: { src: "/images/mockup/category-pants.jpg", alt: "Folded chinos and trousers" }, sortOrder: 7 },
  { id: "cat-sneakers", slug: "sneakers", name: "Sneakers", description: "Clean, versatile sneakers that go with everything.", image: { src: "/images/categories/sneakers.svg", alt: "White sneaker" }, thumbnail: { src: "/images/mockup/category-sneakers.jpg", alt: "High-top sneakers" }, sortOrder: 8 },
  { id: "cat-belts", slug: "belts", name: "Belt", description: "Leather, reversible and woven belts to finish the look.", image: { src: "/images/categories/belts.svg", alt: "Brown leather belt" }, thumbnail: { src: "/images/mockup/category-belts.jpg", alt: "Brown leather belt" }, sortOrder: 9 },
  { id: "cat-wallets", slug: "wallets", name: "Wallet", description: "Slim wallets and card holders in full-grain leather.", image: { src: "/images/categories/wallets.svg", alt: "Brown bifold wallet" }, thumbnail: { src: "/images/mockup/category-wallets.jpg", alt: "Leather wallets" }, sortOrder: 10 },
  { id: "cat-watches", slug: "watches", name: "Watches", description: "Minimal and chronograph watches for work and weekend.", image: { src: "/images/categories/watches.svg", alt: "Chronograph watch" }, thumbnail: { src: "/images/mockup/category-watches.jpg", alt: "Steel and leather watches" }, sortOrder: 11 },
];
