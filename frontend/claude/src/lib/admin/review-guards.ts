/**
 * Pure review-delete guards shared by server code, client row actions,
 * and tests. This module must stay free of "server-only" and "use server"
 * code: client components import it directly, which would be a build
 * error if it contained inline Server Actions.
 */

export type ReviewDeleteStatus = "pending" | "approved" | "rejected";

/**
 * Delete guard (admin findings group D, 2026-12-17). Only spam/TEST
 * reviews may be deleted: an approved review is live on the store, and
 * a verified-purchase review is linked to a real order
 * (private.customer_ordered_product). Returns the refusal message, or
 * null when the review may be deleted. The same checks run again in
 * the admin_delete_product_review RPC — the UI must never be the only
 * gate.
 */
export function reviewDeleteRefusal(review: {
  status: ReviewDeleteStatus;
  verified_purchase: boolean;
}): string | null {
  if (review.status === "approved") {
    return "This review is approved and live on the store, so it cannot be deleted. Reject it first if it should not be shown.";
  }
  if (review.verified_purchase) {
    return "This review is linked to an order and cannot be deleted.";
  }
  return null;
}

/** Roles allowed to delete a review: owner or product manager only. */
export const REVIEW_DELETE_ROLES = ["owner", "product_manager"] as const;

export function canDeleteReview(session: {
  roles: readonly string[];
}): boolean {
  return session.roles.some((role) =>
    (REVIEW_DELETE_ROLES as readonly string[]).includes(role),
  );
}
