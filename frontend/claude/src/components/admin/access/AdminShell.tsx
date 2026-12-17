"use client";
import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useRef, useSyncExternalStore } from "react";
import {
  LayoutDashboard,
  BarChart3,
  Package,
  Plus,
  Tags,
  Star,
  Boxes,
  ShoppingBag,
  Hourglass,
  Users,
  TicketPercent,
  LayoutTemplate,
  Megaphone,
  FileText,
  Palette,
  Store,
  Search,
  ShieldCheck,
  Settings,
  KeyRound,
  Bell,
  Menu,
  ArrowUpRight,
  ImageIcon,
  Blocks,
  PanelsTopLeft,
  ArrowLeftRight,
  LogOut,
  PanelLeftClose,
  PanelLeftOpen,
  X,
} from "lucide-react";
import { signOutStaff } from "@/lib/admin/actions";
import { areaRoles } from "@/lib/admin/constants";

/**
 * Admin sidebar. Navigation groups follow the admin-panel spec with
 * business-friendly labels (never "Taxonomy" in the UI). Groups are gated
 * by role through AREA_ROLES; the owner sees everything because every area
 * includes "owner".
 *
 * Admin Panel v2 (owner item 13): the "Intake & Review" group is removed —
 * Garment intake (/admin/products), the products library
 * (/admin/products/library) and the Activity log (/admin/audit) have no
 * sidebar entries. The routes themselves still exist and stay reachable by
 * direct URL. The two remaining staging-gated tools, Private media
 * (/admin/media) and Categories & Collections (/admin/catalogue), keep
 * their exact previous conditions under the "Staging tools" group.
 * Note: /admin/catalogue was observed rendering the public "Page not
 * found" page on the live Preview (2026-11-15); the link is kept because
 * the tool is gated, not intake — the 404 is now an admin-scoped page
 * (src/app/admin/not-found.tsx, admin-findings C) that explains the
 * staging-only tools instead of the storefront 404. (The
 * /admin/catalogue route itself stays; only the intake/audit entries
 * were removed, and the intake routes now redirect to their catalogue
 * equivalents while /admin/audit renders an explanatory note.)
 * The staging global search form now targets /admin/catalog/products
 * (same "q" parameter the products page filters on) instead of the
 * removed products library.
 *
 * Area mapping notes:
 * - Promotions uses the coupons area (owner, marketing_manager) and SEO
 *   Settings uses the content area (owner, marketing_manager): AREA_ROLES
 *   has no separate marketing area.
 * - Change Password is shown to every staff member (it is self-service),
 *   not only to the settings area (owner-only).
 * - The old "/admin/products/new" sidebar link is superseded by the new
 *   "Add Product" link; the old route now redirects to the dashboard
 *   (owner item 13: garments intake removed).
 *
 * Reference-adaptation pass (admin v2, builder 5): groups follow the
 * reference panel's shape using EXISTING routes only, with role gating
 * and staging-tools conditions unchanged. Coupons moved from Sales to
 * Catalog; Notifications moved from a standalone link into System;
 * Widgets (/admin/content/widgets, content area), Layout
 * (/admin/appearance, content area) and Redirects (/admin/system/redirects,
 * settings area) were added. "Theme Settings" is labelled "Theme &
 * Customize" because the page now also hosts the customize panels. Media
 * stays under Staging tools with its existing conditions — it is not a
 * Content entry.
 *
 * Admin redesign (Phase 2, Wave A): the shell carries the design-system
 * scope class so the scoped admin variables resolve for every workspace
 * page, and the sidebar can collapse to an icon rail. Collapsing is a
 * UI preference only — every link stays reachable as an icon with its
 * label available to assistive technology and on hover, and the mobile
 * drawer always shows full labels. Role gating, staging-tools
 * conditions, the environment badge, the global search form, sign-out
 * and the mobile bottom navigation are unchanged.
 *
 * Redesign v2 (step 1, shell + dashboard): the sidebar is light in
 * both environments, so it uses the maroon logo; the mobile brand
 * keeps the staging-conditional logo because it sits on a maroon
 * badge in the staging phone header (workspace.css), where the
 * maroon logo would be invisible. The header carries a breadcrumb
 * derived from the pathname and nav labels. Nothing else about
 * gating, search, sign-out or navigation changes.
 *
 * Admin simplification Batch 1 (nav regroup): the groups above
 * are regrouped into Main / Orders / Products / Customers / More /
 * Staging tools. Every link keeps its original href and role gate;
 * only "All Orders" is relabelled "Orders". "More" holds the
 * remaining 18 links in their original relative order; Store
 * Settings and General Settings stay separate links, as do Homepage
 * Content and Banners. The breadcrumb derives its section label
 * from the same nav list, so the "Orders" rename flows through.
 *
 * First-click fix (same batch): the nav groups used to be
 * <details open> wrappers with a <summary> heading. The groups are
 * always open and never need to collapse, so the <summary> toggle
 * served no purpose — but it is the only click-intercepting element
 * wrapping the links: a tap/click the browser attributes to the
 * summary toggles (closes) the group instead of following the link,
 * so the link only works on the second click, after the group is
 * open again. The wrappers are now plain <div>s with an <h2>
 * heading (styled by the `h2.aa-nav-group-title` rules in
 * admin-ds.css and workspace.css, which mirror the old summary
 * rules; the collapsed rail still hides the heading via the existing
 * `.aa-nav-group-title` rule, with the divider moved to the group
 * wrapper). No link handler changed: the only
 * onClick on the links closes the mobile drawer, a no-op when it
 * is not open. The separate "Service availability" <details> below
 * the nav is untouched — it is a real disclosure, closed by default.
 */

type NavIcon = typeof LayoutDashboard;
type NavLink = { href: string; label: string; Icon: NavIcon };

/**
 * Versioned localStorage key for the sidebar preference
 * (react_best_practices client-localstorage-schema: versioned keys,
 * minimal data, try/catch around every access). The stored value is
 * "collapsed" or "expanded"; anything else means expanded.
 */
const SIDEBAR_STORAGE_KEY = "attiresarena-admin-sidebar:v1";

/**
 * The stored preference is read through useSyncExternalStore so the
 * server render (expanded) and the hydrated client render agree, and
 * so a change in another tab updates this tab. Same-tab writes do
 * not fire the "storage" event, so the toggle dispatches one itself.
 */
function subscribeSidebarPreference(onStoreChange: () => void): () => void {
  window.addEventListener("storage", onStoreChange);
  return () => window.removeEventListener("storage", onStoreChange);
}

function readSidebarPreference(): boolean {
  try {
    return window.localStorage.getItem(SIDEBAR_STORAGE_KEY) === "collapsed";
  } catch {
    return false;
  }
}

function sidebarServerSnapshot(): boolean {
  return false;
}

export function AdminShell({
  children,
  roles,
  pendingOrderCount = 0,
  stagingTools = false,
  taxonomyTools = false,
}: {
  children: React.ReactNode;
  roles: string[];
  /**
   * New/unconfirmed orders (status "pending"), counted server-side by
   * the workspace layout. The header bell badges this number; 0 shows
   * a plain bell with no badge.
   */
  pendingOrderCount?: number;
  stagingTools?: boolean;
  taxonomyTools?: boolean;
}) {
  const path = usePathname();
  const drawer = useRef<HTMLDialogElement>(null);
  const collapsed = useSyncExternalStore(
    subscribeSidebarPreference,
    readSidebarPreference,
    sidebarServerSnapshot,
  );
  function toggleSidebar() {
    const next = !collapsed;
    try {
      window.localStorage.setItem(
        SIDEBAR_STORAGE_KEY,
        next ? "collapsed" : "expanded",
      );
    } catch {
      // Storage unavailable: the preference simply does not persist.
    }
    window.dispatchEvent(new Event("storage"));
  }
  const staffKnown = roles.length > 0;
  const hasArea = (area: string) =>
    roles.some((role) =>
      (areaRoles(area) as readonly string[]).includes(role),
    );
  // Existing patterns, kept for the Staging tools group conditions.
  const canRead = roles.some((r) =>
    ["owner", "product_manager", "order_manager", "analyst"].includes(r),
  );
  const canManage = roles.some((r) => r === "owner" || r === "product_manager");

  // Batch 1 regroup: Main / Orders / Products / Customers / More /
  // Staging tools. Every link keeps its original href and role gate;
  // only "All Orders" is relabelled "Orders". The "More" group holds
  // the remaining links in their original relative order (Catalog
  // leftovers, then Content, Appearance, Marketing, System).
  const groups: { title: string; links: NavLink[] }[] = [
    {
      title: "Main",
      links: [
        ...(staffKnown
          ? [{ href: "/admin", label: "Dashboard", Icon: LayoutDashboard }]
          : []),
        ...(hasArea("analytics")
          ? [{ href: "/admin/analytics", label: "Analytics", Icon: BarChart3 }]
          : []),
      ],
    },
    {
      title: "Orders",
      links: [
        ...(hasArea("orders")
          ? [{ href: "/admin/sales/orders", label: "Orders", Icon: ShoppingBag }]
          : []),
        ...(hasArea("recovery")
          ? [{ href: "/admin/sales/incomplete", label: "Incomplete Orders", Icon: Hourglass }]
          : []),
      ],
    },
    {
      title: "Products",
      links: [
        ...(hasArea("catalogue")
          ? [
              { href: "/admin/catalog/products", label: "All Products", Icon: Package },
              { href: "/admin/catalog/products/new", label: "Add Product", Icon: Plus },
              { href: "/admin/catalog/categories", label: "Categories", Icon: Tags },
            ]
          : []),
      ],
    },
    {
      title: "Customers",
      links: [
        ...(hasArea("customers")
          ? [{ href: "/admin/sales/customers", label: "Customers", Icon: Users }]
          : []),
      ],
    },
    {
      title: "More",
      links: [
        ...(hasArea("catalogue")
          ? [{ href: "/admin/catalog/reviews", label: "Reviews", Icon: Star }]
          : []),
        ...(hasArea("inventory")
          ? [{ href: "/admin/catalog/inventory", label: "Inventory", Icon: Boxes }]
          : []),
        ...(hasArea("coupons")
          ? [{ href: "/admin/sales/coupons", label: "Coupons", Icon: TicketPercent }]
          : []),
        ...(hasArea("content")
          ? [
              { href: "/admin/content/homepage", label: "Homepage Content", Icon: LayoutTemplate },
              { href: "/admin/content/banners", label: "Banners", Icon: Megaphone },
              { href: "/admin/content/pages", label: "Pages", Icon: FileText },
              { href: "/admin/content/widgets", label: "Widgets", Icon: Blocks },
              { href: "/admin/appearance", label: "Layout", Icon: PanelsTopLeft },
            ]
          : []),
        ...(hasArea("settings")
          ? [
              { href: "/admin/settings/theme", label: "Theme & Customize", Icon: Palette },
              { href: "/admin/settings/store", label: "Store Settings", Icon: Store },
            ]
          : []),
        ...(hasArea("coupons")
          ? [{ href: "/admin/marketing/promotions", label: "Promotions", Icon: Megaphone }]
          : []),
        ...(hasArea("content")
          ? [{ href: "/admin/marketing/seo", label: "SEO Settings", Icon: Search }]
          : []),
        ...(hasArea("users")
          ? [{ href: "/admin/system/users", label: "User role", Icon: ShieldCheck }]
          : []),
        ...(staffKnown
          ? [{ href: "/admin/system/notifications", label: "Notifications", Icon: Bell }]
          : []),
        ...(hasArea("settings")
          ? [
              { href: "/admin/settings/general", label: "General Settings", Icon: Settings },
              { href: "/admin/system/redirects", label: "Redirects", Icon: ArrowLeftRight },
            ]
          : []),
        ...(staffKnown
          ? [{ href: "/admin/settings/password", label: "Change Password", Icon: KeyRound }]
          : []),
      ],
    },
    {
      title: "Staging tools",
      links: [
        ...(canRead && stagingTools && taxonomyTools
          ? [{ href: "/admin/catalogue", label: "Categories & Collections", Icon: Tags }]
          : []),
        ...(canManage && stagingTools
          ? [{ href: "/admin/media", label: "Private media", Icon: ImageIcon }]
          : []),
      ],
    },
  ].filter((group) => group.links.length > 0);

  const allHrefs = groups.flatMap((group) => group.links.map((link) => link.href));
  const current = (href: string) => {
    if (href === "/admin") return path === "/admin";
    if (path === href) return true;
    if (!path.startsWith(`${href}/`)) return false;
    // Longest-prefix wins: /admin/catalog/products/new beats /admin/catalog/products.
    return !allHrefs.some(
      (other) =>
        other !== href &&
        other.startsWith(`${href}/`) &&
        (path === other || path.startsWith(`${other}/`)),
    );
  };

  // Header breadcrumb (redesign v2, step 1): display only, derived from
  // the pathname and the same nav labels as the sidebar — no new routes
  // or behaviour. The section crumb is the longest-prefix nav match;
  // a deeper tail (detail pages) adds its last segment, humanised and
  // shortened so ids never stretch the header.
  const sectionLink = groups
    .flatMap((group) => group.links)
    .find((link) => current(link.href));
  const sectionHref = sectionLink ? sectionLink.href : "/admin";
  const tailSegments = path
    .slice(sectionHref.length)
    .split("/")
    .filter(Boolean);
  const lastTail = tailSegments[tailSegments.length - 1];
  let tailLabel: string | null = null;
  if (lastTail) {
    try {
      tailLabel = decodeURIComponent(lastTail);
    } catch {
      tailLabel = lastTail;
    }
    tailLabel = tailLabel.replaceAll(/[-_]+/g, " ").trim();
    tailLabel =
      tailLabel.length > 0
        ? tailLabel.charAt(0).toUpperCase() + tailLabel.slice(1)
        : null;
    if (tailLabel && tailLabel.length > 16) {
      tailLabel = `${tailLabel.slice(0, 12)}…`;
    }
  }
  const crumbs: { label: string; href?: string }[] = [
    { label: "Admin", href: "/admin" },
  ];
  if (sectionLink && sectionLink.href !== "/admin") {
    crumbs.push({ label: sectionLink.label, href: sectionLink.href });
  }
  if (tailLabel) {
    crumbs.push({ label: tailLabel });
  }

  // Labels sit in spans so the collapsed rail can hide them visually
  // while assistive technology still reads them (see admin-ds.css).
  // The same fragment renders in the sidebar and in the mobile drawer;
  // collapse hiding is scoped to the sidebar, so the drawer always
  // shows full labels.
  const navigation = (
    <>
      <nav aria-label="Admin navigation">
        {groups.map((group) => (
          <div className="aa-nav-group" key={group.title}>
            <h2 className="aa-nav-group-title">{group.title}</h2>
            {group.links.map(({ href, label, Icon }) => (
              // SPEED/1102: no prefetch for admin nav. Every sidebar link
              // entering the viewport otherwise fires an RSC prefetch that
              // runs the proxy auth check, the workspace layout session +
              // pending-order count and the root-layout storefront reads —
              // ~25 of them per admin page load on the Workers Free CPU
              // budget, competing with the page itself and with the click
              // navigation (intermittent Error 1102; a sidebar click that
              // appears to do nothing). The workspace loading.tsx still
              // shows immediately on click.
              <Link
                key={href}
                href={href}
                prefetch={false}
                title={label}
                aria-current={current(href) ? "page" : undefined}
                onClick={() => drawer.current?.close()}
              >
                <Icon size={16} strokeWidth={1.6} aria-hidden="true" />
                <span className="aa-nav-label">{label}</span>
              </Link>
            ))}
          </div>
        ))}
      </nav>
      <details className="aa-unavailable">
        <summary>Service availability</summary>
        <p>
          Online payment is not set up.
        </p>
      </details>
      <Link className="aa-visit-store" href="/" title="Visit store">
        <span className="aa-nav-label">Visit store</span>{" "}
        <ArrowUpRight size={15} aria-hidden="true" />
      </Link>
      {staffKnown ? (
        <>
          <p className="aa-role">
            {roles.map((r) => r.replaceAll("_", " ")).join(", ")} · MFA verified
          </p>
          <form action={signOutStaff}>
            <button className="aa-secondary" title="Sign out">
              <LogOut size={16} strokeWidth={1.6} aria-hidden="true" />
              <span className="aa-nav-label">Sign out</span>
            </button>
          </form>
        </>
      ) : null}
    </>
  );
  return (
    <div
      className="aa-shell aa-admin-ds bg-admin-bg font-admin-sans text-admin-text"
      data-sidebar={collapsed ? "collapsed" : "expanded"}
    >
      <aside id="admin-sidebar" className="aa-sidebar">
        <Link href="/admin" aria-label="Attires Arena administration">
          <Image
            src="/brand/logo-maroon.png"
            alt="Attires Arena"
            width={90}
            height={86}
            style={{ objectFit: "contain" }}
          />
        </Link>
        <p className="aa-eyebrow">Administration</p>
        {navigation}
      </aside>
      <div className="aa-content">
        <header className="aa-top">
          <button
            type="button"
            className="aa-collapse-toggle"
            onClick={toggleSidebar}
            aria-expanded={!collapsed}
            aria-controls="admin-sidebar"
            aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          >
            {collapsed ? (
              <PanelLeftOpen size={18} strokeWidth={1.6} aria-hidden="true" />
            ) : (
              <PanelLeftClose size={18} strokeWidth={1.6} aria-hidden="true" />
            )}
          </button>
          <nav aria-label="Breadcrumb" className="aa-breadcrumb">
            <ol>
              {crumbs.map((crumb, index) => {
                const isLast = index === crumbs.length - 1;
                return (
                  <li key={`${index}-${crumb.label}`}>
                    {isLast || !crumb.href ? (
                      <span aria-current={isLast ? "page" : undefined}>
                        {crumb.label}
                      </span>
                    ) : (
                      <Link href={crumb.href}>{crumb.label}</Link>
                    )}
                  </li>
                );
              })}
            </ol>
          </nav>
          <button
            type="button"
            className="aa-mobile-toggle aa-secondary"
            onClick={() => drawer.current?.showModal()}
            aria-haspopup="dialog"
          >
            <Menu size={18} strokeWidth={1.6} aria-hidden="true" />
            Menu
          </button>
          <span className="aa-mobile-brand-wrap" aria-hidden="true">
            <Image
              className="aa-mobile-brand"
              src={stagingTools ? "/brand/logo-white.png" : "/brand/logo-maroon.png"}
              alt=""
              width={40}
              height={38}
            />
            <span className="aa-mobile-brand-name">Attires Arena</span>
          </span>
          {canRead && stagingTools ? (
            <form className="aa-global-search" action="/admin/catalog/products">
              <Search size={16} strokeWidth={1.6} aria-hidden="true" />
              <input
                name="q"
                type="search"
                aria-label="Search products"
                placeholder="Search products…"
                maxLength={120}
              />
            </form>
          ) : (
            <span className="aa-admin-title">Administration</span>
          )}
          <div className="aa-top-actions">
            {hasArea("orders") ? (
              <Link
                href="/admin/sales/orders"
                className="aa-notification-bell"
                aria-label={
                  pendingOrderCount > 0
                    ? `Notifications: ${pendingOrderCount} new ${pendingOrderCount === 1 ? "order" : "orders"}`
                    : "Notifications: no new orders"
                }
                title="Notifications: new orders"
              >
                <Bell size={18} strokeWidth={1.6} aria-hidden="true" />
                {pendingOrderCount > 0 ? (
                  <span className="aa-notification-badge" aria-hidden="true">
                    {pendingOrderCount > 99 ? "99+" : pendingOrderCount}
                  </span>
                ) : null}
              </Link>
            ) : null}
            <span className="aa-environment">
              <ShieldCheck size={14} aria-hidden="true" />
              {stagingTools ? "Staging workspace" : "Store management"}
            </span>
          </div>
        </header>
        <dialog ref={drawer} className="aa-drawer" aria-label="Administration menu">
          <button type="button" className="aa-secondary" onClick={() => drawer.current?.close()}>
            <X size={16} strokeWidth={1.6} aria-hidden="true" />
            Close menu
          </button>
          {navigation}
        </dialog>
        {children}
        {stagingTools && (
          <nav className="aa-admin-bottom" aria-label="Mobile admin navigation">
            <Link href="/admin" aria-current={path === "/admin" ? "page" : undefined}>
              <LayoutDashboard size={20} aria-hidden="true" />
              Home
            </Link>
            {canRead && taxonomyTools && (
              <Link
                href="/admin/catalogue"
                aria-current={path === "/admin/catalogue" ? "page" : undefined}
              >
                <Tags size={20} aria-hidden="true" />
                Categories
              </Link>
            )}
            <button type="button" onClick={() => drawer.current?.showModal()} aria-haspopup="dialog">
              <Menu size={20} aria-hidden="true" />
              More
            </button>
          </nav>
        )}
      </div>
    </div>
  );
}
