import type { HeaderSettings } from "@/types";

export const header: HeaderSettings = {
  announcement: {
    enabled: true,
    left: "Nationwide delivery: ৳50 inside Barishal City · ৳140 outside",
    items: ["Authentic Brands", "Premium Quality", "Easy Returns"],
    promo: "Style Elevated. Always.",
    rightLinks: [],
  },
  searchPlaceholder: "Search for fashion, brands, styles...",
  sticky: true,
  navigation: [
    { label: "Home", href: "/" },
    {
      label: "Men",
      href: "/shop",
      children: [
        { label: "Casual", href: "/category/casual-shirt" },
        { label: "Formal", href: "/category/formal-shirt" },
        { label: "Denim", href: "/category/denim-shirt" },
        { label: "Solid", href: "/category/solid-shirt" },
        { label: "Print", href: "/category/print-shirt" },
        { label: "Check", href: "/category/check-shirt" },
        { label: "Pants", href: "/category/pants" },
        { label: "Sneakers", href: "/category/sneakers" },
        { label: "Belt", href: "/category/belts" },
        { label: "Wallet", href: "/category/wallets" },
        { label: "Watches", href: "/category/watches" },
      ],
    },
    { label: "New Arrivals", href: "/shop?sort=newest" },
    { label: "Deals", href: "/shop?offers=1" },
    {
      label: "About",
      href: "/about",
      children: [
        { label: "Our Story", href: "/about" },
        { label: "Contact Us", href: "/contact" },
        { label: "FAQ", href: "/faq" },
      ],
    },
  ],
};
