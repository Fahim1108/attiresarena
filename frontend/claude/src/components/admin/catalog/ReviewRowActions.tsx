"use client";

import { useActionState, useRef, useState } from "react";
import { FormMessage, SubmitButton } from "@/components/admin/ui-client";
import type { AdminActionResult } from "@/lib/admin/authorization";
import {
  reviewDeleteRefusal,
  type ReviewDeleteStatus,
} from "@/lib/admin/review-guards";

/** Shape of the moderation Server Action used with useActionState. */
export type ModerateReviewAction = (
  prev: AdminActionResult | null,
  formData: FormData,
) => Promise<AdminActionResult>;

export type DeleteReviewAction = (
  prev: AdminActionResult | null,
  formData: FormData,
) => Promise<AdminActionResult>;

/**
 * Approve/Reject row actions for one review, following the coupon
 * toggle shape (small FormData forms, one shared action state).
 * Re-moderation is allowed: approving an approved review (or
 * rejecting a rejected one) simply re-sets the status.
 *
 * Delete is owner/product-manager only and spam/TEST only: the button
 * is hidden for other roles, disabled with the refusal reason for
 * approved (live) or order-linked reviews, and asks twice — a confirm
 * dialog, then the server action, whose RPC re-checks every guard and
 * writes the deletion to admin_audit_logs.
 */
export function ReviewRowActions({
  reviewId,
  author,
  status,
  verifiedPurchase,
  canDelete,
  moderateAction,
  deleteAction,
}: {
  reviewId: string;
  author: string;
  status: ReviewDeleteStatus;
  verifiedPurchase: boolean;
  canDelete: boolean;
  moderateAction: ModerateReviewAction;
  deleteAction: DeleteReviewAction;
}) {
  const [state, formAction] = useActionState(moderateAction, null);
  const [deleteState, deleteFormAction] = useActionState(deleteAction, null);
  const dialog = useRef<HTMLDialogElement>(null);
  const [dialogOpen, setDialogOpen] = useState(false);
  const refusal = reviewDeleteRefusal({ status, verified_purchase: verifiedPurchase });
  return (
    <div className="aa-cell-actions">
      <form action={formAction} method="post" style={{ display: "inline" }}>
        <input type="hidden" name="id" value={reviewId} />
        <input type="hidden" name="approved" value="true" />
        <button
          type="submit"
          className="aa-row-action"
          aria-label={`Approve review by ${author}`}
        >
          Approve
        </button>
      </form>{" "}
      <form action={formAction} method="post" style={{ display: "inline" }}>
        <input type="hidden" name="id" value={reviewId} />
        <input type="hidden" name="approved" value="false" />
        <button
          type="submit"
          className="aa-row-action"
          aria-label={`Reject review by ${author}`}
        >
          Reject
        </button>
      </form>
      {canDelete ? (
        <>
          {" "}
          {refusal !== null ? (
            <button
              type="button"
              className="aa-row-action aa-row-action--danger"
              disabled
              aria-label={`Delete review by ${author} (unavailable: ${refusal})`}
              title={refusal}
            >
              Delete
            </button>
          ) : (
            <button
              type="button"
              className="aa-row-action aa-row-action--danger"
              aria-label={`Delete review by ${author}`}
              onClick={() => {
                setDialogOpen(true);
                dialog.current?.showModal();
              }}
            >
              Delete
            </button>
          )}
          <dialog
            ref={dialog}
            className="aa-dialog"
            onClose={() => setDialogOpen(false)}
            aria-label={`Delete review by ${author}`}
          >
            {dialogOpen ? (
              <form action={deleteFormAction} method="post">
                <h2>Delete this review?</h2>
                <p>
                  Only spam or TEST reviews should be deleted. This is
                  permanent — the review and its photos are gone, and the
                  deletion is written to the audit log.
                </p>
                <input type="hidden" name="id" value={reviewId} />
                <FormMessage state={deleteState} />
                <div className="aa-dialog-actions">
                  <button
                    type="button"
                    className="aa-secondary"
                    onClick={() => dialog.current?.close()}
                  >
                    Cancel
                  </button>
                  <SubmitButton pendingLabel="Deleting…" danger>
                    Delete review
                  </SubmitButton>
                </div>
              </form>
            ) : null}
          </dialog>
        </>
      ) : null}
      {state && !state.ok ? <FormMessage state={state} /> : null}
    </div>
  );
}
