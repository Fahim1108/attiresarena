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
 * in the guard trigger and the RPC allowlist).
 * Which buttons show: pending rows show BOTH Revived and Lost
 * (owner's order 2026-12-01 — Revive on a pending row writes
 * recovery_status='pending', a no-op write through the same server
 * action); Lost rows show Revived only; contacted rows show Lost
 * only (the trigger still refuses contacted -> pending, so Revive
 * there would only ever error). "Recovered" is never offered: the
 * database records it only from a linked purchase.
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

  const showRevived = currentRecovery === "lost" || currentRecovery === "pending";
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
