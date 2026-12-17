import { redirect } from "next/navigation";

/**
 * REMOVED (owner item 13): the intake product record / workspace page was
 * removed from the admin UI. The file is kept, and no intake code or
 * components were deleted; catalogue product records live at
 * /admin/catalog/products/[id], so this route retargets there with the
 * same id (admin-findings C, 2026-12-17) instead of bouncing to the
 * dashboard. An id with no catalogue product shows that page's
 * not-found state.
 */
export default async function ProductRecord({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  redirect(`/admin/catalog/products/${id}`);
}
