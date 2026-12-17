import Link from "next/link";

/**
 * Admin 404 (admin-findings C, 2026-12-17). The public storefront 404
 * used to render for admin URLs too, so a staff member following a
 * bookmark to a staging-only tool (/admin/catalogue,
 * /admin/media) saw "Page not found" with no explanation. This
 * admin-scoped page keeps the 404 status and explains the staging-only
 * tools; it also covers mistyped /admin/* URLs. It renders without
 * the workspace shell (no session is required to see a 404).
 */
export default function AdminNotFound() {
  return (
    <main id="main" tabIndex={-1} className="aa-main aa-main--ds">
      <h1>Page not found</h1>
      <p>This admin page doesn&apos;t exist here.</p>
      <p>
        Categories &amp; Collections (/admin/catalogue) and Private media
        (/admin/media) are staging-only tools — they are not available on
        the live site.
      </p>
      <p>
        <Link href="/admin">Back to the dashboard</Link>
      </p>
    </main>
  );
}
