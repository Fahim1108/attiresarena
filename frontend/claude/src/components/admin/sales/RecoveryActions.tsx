"use client";

import { useActionState } from "react";
import { RECOVERY_STATUS_LABELS, type RecoveryStatus } from "@/lib/admin/constants";
import { FormMessage, SubmitButton } from "@/components/admin/ui-client";
import type { SalesAction } from "./types";

/**
 * Manual recovery actions: no follow-up note.
 * "Mark as Lost" writes recovery_status='lost' through the existing
 * RPC (the server action supplies the fixed staff note the RPC and
 * the recovery log still require). "Mark as Revived" writes
 * recovery_status='pending' — the Lost row goes back in the
 * follow-up queue (migration 20261127000100 allows lost -> pending
 * in the guard trigger and the RPC allowlist). "Mark as Contacted"
 * writes recovery_status='contacted' — the trigger and RPC already
 * allowed pending -> contacted and stamp contacted_at, but the
 * server schema used to reject it, so staff could never record that
 * they had reached the customer.
 * Which buttons show: pending rows show Contacted and Lost (Revive
 * is NOT shown there anymore: Revive on a pending row writes
 * pending -> pending, a no-op — the list already hid it, and the
 * detail page now matches); Lost rows show Revived only; contacted
 * rows show Lost only (the trigger still refuses contacted ->
 * pending, so Revive there would only ever error). "Recovered" is
 * never offered: the database records it only from a linked
 * purchase.
 * No messages are sent from this panel.
 */
export function RecoveryActions({
  sessionId,
  expectedUpdatedAt,
  currentRecovery,
  action,
}: {
  sessionId: string;
  expectedUpdatedAt: string;
  currentRecovery: RecoveryStatus;
  action: SalesAction;
}) {
  const [state, formAction] = useActionState(action, null);

  if (currentRecovery === "recovered") {
    return (
      <>
        <FormMessage state={state} />
        <p className="aa-notice aa-notice--info">
          This checkout is marked {RECOVERY_STATUS_LABELS[currentRecovery]} and has no further
          manual recovery actions. Recovered was recorded automatically from a linked purchase.
        </p>
      </>
    );
  }

  // Revive only on Lost rows (the undo path). Pending rows show
  // Contacted + Lost — a pending Revive would write pending ->
  // pending, a no-op, so it is not offered (matches the list).
  const showRevived = currentRecovery === "lost";
  const showContacted = currentRecovery === "pending";
  const showLost = currentRecovery === "pending" || currentRecovery === "contacted";

  return (
    <div>
      <FormMessage state={state} />
      <div className="aa-form-actions">
        {showRevived && (
          <form action={formAction} method="post">
            <input type="hidden" name="id" value={sessionId} />
            <input type="hidden" name="expected_updated_at" value={expectedUpdatedAt} />
            <input type="hidden" name="new_status" value="pending" />
            <SubmitButton pendingLabel="Saving…" className="aa-row-action aa-row-action--primary">Mark as Revived</SubmitButton>
          </form>
        )}
        {showContacted && (
          <form action={formAction} method="post">
            <input type="hidden" name="id" value={sessionId} />
            <input type="hidden" name="expected_updated_at" value={expectedUpdatedAt} />
            <input type="hidden" name="new_status" value="contacted" />
            <SubmitButton pendingLabel="Saving…" className="aa-row-action aa-row-action--primary">Mark as Contacted</SubmitButton>
          </form>
        )}
        {showLost && (
          <form action={formAction} method="post">
            <input type="hidden" name="id" value={sessionId} />
            <input type="hidden" name="expected_updated_at" value={expectedUpdatedAt} />
            <input type="hidden" name="new_status" value="lost" />
            <SubmitButton pendingLabel="Saving…" className="aa-row-action aa-row-action--danger">Mark as Lost</SubmitButton>
          </form>
        )}
      </div>
    </div>
  );
}
