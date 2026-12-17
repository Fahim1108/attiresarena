import { redirect } from "next/navigation";

/**
 * REMOVED (owner item 13): Garments intake ("Product drafts") was removed
 * from the admin UI. The file is kept, and no intake code or components
 * were deleted. The intake list has no replacement; its closest
 * catalogue equivalent is the product list, so this route retargets
 * there (admin-findings C, 2026-12-17) instead of bouncing to the
 * dashboard with no explanation.
 */
export default function ProductsPage() {
  redirect("/admin/catalog/products");
}
