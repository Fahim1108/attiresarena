"use client";

import { useActionState } from "react";
import type { RecoveryStatus } from "@/lib/admin/constants";
import { FormMessage, SubmitButton } from "@/components/admin/ui-client";
import { StatusBadge } from "@/components/admin/ui";
import type { SalesAction } from "./types";

/**
 * Recovery cell for the Incomplete Orders LIST rows (owner's order
 * 2026-12-01: the buttons live on the list row itself, not inside the
 * detail page — "এত ভিতরে কেন, এত জটিল কেন"). Three options across
 * the statuses; after choosing, the cell shows the chosen word.
 *
 * - Pending: [Contacted] [Lost]. Revive is NOT shown: Revive on a
 *   pending row is a silent no-op by design — the RPC returns early
 *   when the status is unchanged (migration 20261127000100), so no
 *   log entry is written and nothing changes. A pending row whose
 *   latest manual log entry is a revive shows a "Revived" badge
 *   above the button (wasRevived, derived in the loader) — never a
 *   "Pending" badge; only a real lost -> pending revive ever earns
 *   the badge. (Owner's order 2026-12-01: drop the dead Revive
 *   button from pending rows; it only ever misled staff into
 *   thinking it worked.)
 * - Contacted: [Lost] only. Revive is never shown: the DB trigger
 *   refuses contacted -> pending, so it could only ever error.
 * - Lost: "Lost" badge + [Revive] (undo path).
 * - Recovered: "Recovered" badge, no buttons (recorded only from a
 *   linked purchase, never manually).
 * Reuses the detail page's server action and pill styling (Revive
 * solid primary, Lost danger-outline). No messages are sent.
 */
export function RecoveryCell({
  sessionId,
  expectedUpdatedAt,
  currentRecovery,
  wasRevived,
  customerName,
  action,
}: {
  sessionId: string;
  expectedUpdatedAt: string;
  currentRecovery: RecoveryStatus;
  wasRevived: boolean;
  customerName: string;
  action: SalesAction;
}) {
  const [state, formAction] = useActionState(action, null);

  if (currentRecovery === "recovered") {
    return (
      <div>
        <FormMessage state={state} />
        <StatusBadge tone="success">Recovered</StatusBadge>
      </div>
    );
  }

  // Revive only on Lost rows (the undo path). Pending rows show
  // Contacted + Lost — a pending Revive is a silent no-op by design,
  // so offering the button there only misleads.
  const showRevived = currentRecovery === "lost";
  const showContacted = currentRecovery === "pending";
  const showLost = currentRecovery === "pending" || currentRecovery === "contacted";

  return (
    <div>
      <FormMessage state={state} />
      {currentRecovery === "lost" ? (
        <div style={{ marginBottom: "0.5rem" }}>
          <StatusBadge tone="neutral">Lost</StatusBadge>
        </div>
      ) : null}
      {currentRecovery === "pending" && wasRevived ? (
        <div style={{ marginBottom: "0.5rem" }}>
          <StatusBadge tone="info">Revived</StatusBadge>
        </div>
      ) : null}
      <div className="aa-form-actions" style={{ marginTop: 0 }}>
        {showRevived && (
          <form action={formAction} method="post">
            <input type="hidden" name="id" value={sessionId} />
            <input type="hidden" name="expected_updated_at" value={expectedUpdatedAt} />
            <input type="hidden" name="new_status" value="pending" />
            <SubmitButton
              pendingLabel="Saving…"
              className="aa-row-action aa-row-action--primary"
              ariaLabel={`Mark ${customerName} as revived`}
            >
              Revive
            </SubmitButton>
          </form>
        )}
        {showContacted && (
          <form action={formAction} method="post">
            <input type="hidden" name="id" value={sessionId} />
            <input type="hidden" name="expected_updated_at" value={expectedUpdatedAt} />
            <input type="hidden" name="new_status" value="contacted" />
            <SubmitButton
              pendingLabel="Saving…"
              className="aa-row-action aa-row-action--primary"
              ariaLabel={`Mark ${customerName} as contacted`}
            >
              Contacted
            </SubmitButton>
          </form>
        )}
        {showLost && (
          <form action={formAction} method="post">
            <input type="hidden" name="id" value={sessionId} />
            <input type="hidden" name="expected_updated_at" value={expectedUpdatedAt} />
            <input type="hidden" name="new_status" value="lost" />
            <SubmitButton
              pendingLabel="Saving…"
              className="aa-row-action aa-row-action--danger"
              ariaLabel={`Mark ${customerName} as lost`}
            >
              Lost
            </SubmitButton>
          </form>
        )}
      </div>
    </div>
  );
}
