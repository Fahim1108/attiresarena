import { redirect } from "next/navigation";

/**
 * REMOVED (owner item 13): the intake "Add product draft" page was removed
 * from the admin UI. The file is kept, and no intake code or components
 * were deleted; new catalogue products are created at
 * /admin/catalog/products/new, so this route retargets there
 * (admin-findings C, 2026-12-17) instead of bouncing to the dashboard.
 */
export default function NewProduct() {
  redirect("/admin/catalog/products/new");
}
