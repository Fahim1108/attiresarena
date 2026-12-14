/**
 * Pure helpers for the homepage product rails. The rails paginate on the
 * page itself (Fahim, 2026-12-13): page numbers 1, 2, 3 below the grid,
 * no separate "View All" link. Page size is the section's limit
 * (admin "How many products", default 8) — page 1 is exactly the rail
 * the homepage showed before, pages 2+ reveal the rest.
 *
 * 8 per page on every device (Fahim, 2026-12-14, superseding the
 * same-day mobile-4 rule): the grid CSS no longer hides items 5+
 * below 768px, so a phone shows all 8 products of a page and the
 * rest sit on pages 2+. The pager is computed from the effective
 * page size (see effectiveRailPageSize), so 16 products are 2 pages
 * of 8 on mobile and on desktop alike, and no product is hidden
 * anywhere.
 */

/** How many pages a list needs at this page size (at least 1). */
export function totalPagesFor(total: number, pageSize: number): number {
  const size = Math.max(1, Math.floor(pageSize) || 8);
  return Math.max(1, Math.ceil(Math.max(0, total) / size));
}

/**
 * The page size a rail actually uses: the section's admin limit
 * (default 8) on every device — phone and desktop alike. The pager
 * must be computed from this value, never from the raw limit, or
 * pages would disagree with what is rendered.
 */
export function effectiveRailPageSize(limit: number): number {
  return Math.max(1, Math.floor(limit) || 8);
}

/** The items on one 1-based page, in order. Out-of-range pages clamp. */
export function pageItems<T>(items: readonly T[], page: number, pageSize: number): T[] {
  const size = Math.max(1, Math.floor(pageSize) || 8);
  const total = totalPagesFor(items.length, size);
  const current = Math.min(Math.max(1, Math.floor(page) || 1), total);
  return items.slice((current - 1) * size, current * size);
}

/**
 * Page numbers to render, with ellipsis windows — the same shape as the
 * shop's Pagination component (all pages when 7 or fewer, else first,
 * current ± 1, last, with "…" gaps), so the two paginations read as one
 * site pattern.
 */
export function paginationPages(current: number, total: number): (number | "…")[] {
  if (total <= 7) return Array.from({ length: total }, (_, i) => i + 1);
  const out: (number | "…")[] = [1];
  const start = Math.max(2, current - 1), end = Math.min(total - 1, current + 1);
  if (start > 2) out.push("…");
  for (let i = start; i <= end; i++) out.push(i);
  if (end < total - 1) out.push("…");
  out.push(total);
  return out;
}
