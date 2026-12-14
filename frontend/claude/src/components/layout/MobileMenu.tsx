"use client";

import { ChevronDown, Heart, Package, User } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { Drawer } from "@/components/ui/Modal";
import { useStorefront } from "@/context/StorefrontContext";
import { cn } from "@/lib/cn";
import type { NavItem } from "@/types";

/**
 * Hamburger menu. Owner structure (2026-12-04): Home first, then a
 * "Category" item holding every primary category; each primary
 * expands to its secondaries. Other items (New Arrivals, Deals,
 * About…) keep their place after Category. The desktop nav keeps
 * primaries as top-level items with hover dropdowns.
 */
export function MobileMenu({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { header } = useStorefront();
  const [expanded, setExpanded] = useState<ReadonlySet<string>>(new Set());
  const toggle = (key: string) =>
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });

  const categories = header.navigation.filter((item) => item.isCategory);
  // Display list: navigation order, with all primaries collapsed
  // into one "Category" entry where the first primary sits
  // (right after Home in the live navigation).
  const entries: Array<{ kind: "item"; item: NavItem } | { kind: "category" }> = [];
  for (const item of header.navigation) {
    if (item.isCategory) {
      if (!entries.some((e) => e.kind === "category")) entries.push({ kind: "category" });
    } else {
      entries.push({ kind: "item", item });
    }
  }

  const chevron = (isOpen: boolean) => (
    <ChevronDown className={cn("h-4 w-4 shrink-0 text-ink-muted transition-transform", isOpen && "rotate-180")} aria-hidden />
  );

  const secondaryLinks = (item: NavItem) => (
    <ul className="animate-dropdown-in grid grid-cols-2 gap-1 px-3 pb-4">
      {item.children?.map((c) => (
        <li key={c.href}>
          <Link prefetch={false} href={c.href} onClick={onClose} className="aa-press block rounded-control bg-[#F7F6F5] px-3 py-3 text-sm text-ink hover:bg-selected hover:text-primary">
            {c.label}
          </Link>
        </li>
      ))}
      <li className="col-span-2">
        <Link prefetch={false} href={item.href} onClick={onClose} className="block px-3 py-2 text-sm font-medium text-primary">
          View all {item.label.toLowerCase()}
        </Link>
      </li>
    </ul>
  );

  return (
    <Drawer open={open} onClose={onClose} title="Menu" side="left">
      <nav aria-label="Mobile" className="px-2 py-3">
        <ul>
          {entries.map((entry) => {
            if (entry.kind === "category") {
              const isOpen = expanded.has("category");
              return (
                <li key="category" className="border-b border-line/70 last:border-0">
                  <button
                    type="button"
                    onClick={() => toggle("category")}
                    aria-expanded={isOpen}
                    className="aa-press flex w-full items-center justify-between px-3 py-4 text-left text-[15px] text-ink"
                  >
                    Category
                    {chevron(isOpen)}
                  </button>
                  {isOpen && (
                    <ul className="animate-dropdown-in border-t border-line/60 pb-2 pl-3">
                      {categories.map((primary) => {
                        const key = `category:${primary.href}`;
                        const primaryOpen = expanded.has(key);
                        return (
                          // Light divider between primaries so each row
                          // reads as separate (owner 2026-12-04).
                          <li key={primary.href} className="border-b border-line/60 last:border-0">
                            {primary.children?.length ? (
                              <>
                                <button
                                  type="button"
                                  onClick={() => toggle(key)}
                                  aria-expanded={primaryOpen}
                                  className="aa-press flex w-full items-center justify-between px-3 py-3 text-left text-[15px] text-ink"
                                >
                                  {primary.label}
                                  {chevron(primaryOpen)}
                                </button>
                                {primaryOpen && secondaryLinks(primary)}
                              </>
                            ) : (
                              <Link prefetch={false} href={primary.href} onClick={onClose} className="block px-3 py-3 text-[15px] text-ink">
                                {primary.label}
                              </Link>
                            )}
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </li>
              );
            }
            const item = entry.item;
            const key = `item:${item.label}`;
            const isOpen = expanded.has(key);
            return (
              <li key={item.label} className="border-b border-line/70 last:border-0">
                {item.children?.length ? (
                  <>
                    <button
                      type="button"
                      onClick={() => toggle(key)}
                      aria-expanded={isOpen}
                      className="aa-press flex w-full items-center justify-between px-3 py-4 text-left text-[15px] text-ink"
                    >
                      {item.label}
                      {chevron(isOpen)}
                    </button>
                    {isOpen && secondaryLinks(item)}
                  </>
                ) : (
                  <Link prefetch={false} href={item.href} onClick={onClose} className={cn("block px-3 py-4 text-[15px]", item.highlight ? "text-primary" : "text-ink")}>
                    {item.label}
                  </Link>
                )}
              </li>
            );
          })}
        </ul>
        <div className="mt-6 grid grid-cols-3 gap-2 px-1">
          {[
            { href: "/account", label: "Account", Icon: User },
            { href: "/wishlist", label: "Wishlist", Icon: Heart },
            { href: "/track-order", label: "Track", Icon: Package },
          ].map(({ href, label, Icon }) => (
            <Link prefetch={false} key={href} href={href} onClick={onClose} className="flex flex-col items-center gap-1.5 rounded-card border border-line py-4 text-xs text-ink hover:border-primary/40 hover:text-primary">
              <Icon className="h-5 w-5" aria-hidden />
              {label}
            </Link>
          ))}
        </div>
      </nav>
    </Drawer>
  );
}
