"use client";

import { useActionState, useRef, useState } from "react";
import { Copy, Check } from "lucide-react";
import {
  formatDateTime,
  formatMoney,
  paymentProviderLabel,
  paymentSubmissionStatusLabel,
} from "@/lib/admin/format";
import type { PaymentSubmission } from "@/lib/admin/orders";
import { resolveInvoicePayment } from "./invoice-helpers";
import { Badge } from "@/components/ui/Badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/design-system/Card";
import { FormMessage, SubmitButton } from "@/components/admin/ui-client";
import type { SalesAction } from "./types";

/**
 * Advance-payment verification card (migration 20261121000100): the
 * bKash/Nagad receipt the customer submitted with the order — provider,
 * Transaction ID, sender number, advance amount, and verification
 * status — with Mark verified / Reject actions. Both actions confirm
 * first and always report a real success or error message; nothing
 * here is a silent void action. Admin design-system tokens only
 * (Card, Badge, aa-button / aa-secondary); no new colours or fonts.
 */
export function PaymentVerificationCard({
  submission,
  orderNote = null,
  isSample,
  verifyAction,
}: {
  /** Latest submission for the order, or null when none was recorded. */
  submission: PaymentSubmission | null;
  /**
   * Order note: older orders carry their payment only as a
   * "[Advance payment] …" line here, with no submission row. Shown
   * as a read-only record when there is no submission — never as
   * something verifiable, since there is no submission to decide on.
   */
  orderNote?: string | null;
  isSample: boolean;
  verifyAction: SalesAction;
}) {
  const [state, formAction] = useActionState(verifyAction, null);
  const dialog = useRef<HTMLDialogElement>(null);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [verdict, setVerdict] = useState<"verified" | "rejected" | null>(null);
  const [copied, setCopied] = useState(false);

  const openDialog = (next: "verified" | "rejected") => {
    setVerdict(next);
    setDialogOpen(true);
    dialog.current?.showModal();
  };

  const copyTransactionId = async (transactionId: string) => {
    try {
      await navigator.clipboard.writeText(transactionId);
    } catch {
      // Clipboard API unavailable (older browsers, insecure context):
      // fall back to a selected textarea so the copy still works.
      const area = document.createElement("textarea");
      area.value = transactionId;
      document.body.appendChild(area);
      area.select();
      document.execCommand("copy");
      document.body.removeChild(area);
    }
    setCopied(true);
    window.setTimeout(() => setCopied(false), 2000);
  };

  // No submission row: an older order may still carry its payment as
  // a line in the order note. Surface it read-only instead of
  // "No advance payment found" — the amount was never recorded, so
  // none is shown, and there is nothing to verify here.
  const notePayment = submission ? null : resolveInvoicePayment(null, orderNote);

  const badgeTone =
    submission?.status === "verified"
      ? "success"
      : submission?.status === "rejected"
        ? "neutral"
        : "warning";

  return (
    <Card>
      <CardHeader>
        <CardTitle headingLevel="h2">Advance payment</CardTitle>
        <CardDescription>
          Check payment app first.
        </CardDescription>
      </CardHeader>
      <CardContent>
        {isSample ? (
          <p className="aa-notice aa-notice--warning" role="status">
            Verification is off.
          </p>
        ) : !submission ? (
          notePayment ? (
            <div className="space-y-4">
              <dl className="aa-fact-grid">
                <div>
                  <dt>Provider</dt>
                  <dd>{paymentProviderLabel(notePayment.provider)}</dd>
                </div>
                <div>
                  <dt>Transaction ID</dt>
                  <dd>
                    <code className="font-mono">{notePayment.transactionId}</code>{" "}
                    <button
                      type="button"
                      className="aa-secondary inline-flex items-center gap-1"
                      onClick={() => copyTransactionId(notePayment.transactionId)}
                      aria-label={`Copy Transaction ID ${notePayment.transactionId}`}
                    >
                      {copied ? (
                        <Check size={14} strokeWidth={2} aria-hidden="true" />
                      ) : (
                        <Copy size={14} strokeWidth={2} aria-hidden="true" />
                      )}
                      {copied ? "Copied" : "Copy"}
                    </button>
                  </dd>
                </div>
                <div>
                  <dt>Sender number</dt>
                  <dd>{notePayment.senderNumber}</dd>
                </div>
                <div>
                  <dt>Advance paid</dt>
                  <dd>Not recorded</dd>
                </div>
              </dl>
              <p className="text-sm leading-6 text-admin-text-secondary">
                Recorded in the order note only — no payment submission on
                file, so it cannot be verified here. Check the payment app
                before confirming the order.
              </p>
            </div>
          ) : (
            <p className="text-sm leading-6 text-admin-text-secondary">
              No advance payment found.
            </p>
          )
        ) : (
          <div className="space-y-4">
            <FormMessage state={dialogOpen ? null : state} />
            <dl className="aa-fact-grid">
              <div>
                <dt>Provider</dt>
                <dd>{paymentProviderLabel(submission.provider)}</dd>
              </div>
              <div>
                <dt>Transaction ID</dt>
                <dd>
                  <code className="font-mono">{submission.transaction_id}</code>{" "}
                  <button
                    type="button"
                    className="aa-secondary inline-flex items-center gap-1"
                    onClick={() => copyTransactionId(submission.transaction_id)}
                    aria-label={`Copy Transaction ID ${submission.transaction_id}`}
                  >
                    {copied ? (
                      <Check size={14} strokeWidth={2} aria-hidden="true" />
                    ) : (
                      <Copy size={14} strokeWidth={2} aria-hidden="true" />
                    )}
                    {copied ? "Copied" : "Copy"}
                  </button>
                </dd>
              </div>
              <div>
                <dt>Sender number</dt>
                <dd>{submission.sender_number}</dd>
              </div>
              <div>
                <dt>Advance paid</dt>
                <dd>{formatMoney(submission.advance_minor)}</dd>
              </div>
              <div>
                <dt>Submitted</dt>
                <dd>
                  <time dateTime={submission.submitted_at}>
                    {formatDateTime(submission.submitted_at)}
                  </time>
                </dd>
              </div>
              {submission.verified_at ? (
                <div>
                  <dt>Decided</dt>
                  <dd>
                    <time dateTime={submission.verified_at}>
                      {formatDateTime(submission.verified_at)}
                    </time>
                  </dd>
                </div>
              ) : null}
              <div>
                <dt>Status</dt>
                <dd>
                  <Badge tone={badgeTone}>
                    {paymentSubmissionStatusLabel(submission.status)}
                  </Badge>
                </dd>
              </div>
            </dl>
            {submission.status === "submitted" ? (
              <div className="aa-form-actions">
                <button
                  type="button"
                  className="aa-button"
                  onClick={() => openDialog("verified")}
                >
                  Mark verified
                </button>
                <button
                  type="button"
                  className="aa-secondary"
                  onClick={() => openDialog("rejected")}
                >
                  Reject
                </button>
              </div>
            ) : (
              <p className="text-sm leading-6 text-admin-text-secondary">
                {submission.status === "verified"
                  ? "This advance payment was verified. The remaining amount is collected on delivery."
                  : "This payment was rejected. Its Transaction ID is free for a corrected re-submission."}
              </p>
            )}
          </div>
        )}
      </CardContent>

      <dialog
        ref={dialog}
        className="aa-dialog"
        onClose={() => {
          setDialogOpen(false);
          setVerdict(null);
        }}
        aria-label="Confirm payment verification"
      >
        {dialogOpen && verdict && submission ? (
          <form action={formAction} method="post">
            <h2>
              {verdict === "verified"
                ? "Mark this advance payment verified?"
                : "Reject this advance payment?"}
            </h2>
            <p>
              {verdict === "verified" ? (
                <>
                  {paymentProviderLabel(submission.provider)} Transaction ID{" "}
                  <code className="font-mono">{submission.transaction_id}</code>{" "}
                  from {submission.sender_number} will be marked verified, and
                  the order&apos;s payment status will become Paid. Confirm
                  the order afterwards to start packing.
                </>
              ) : (
                <>
                  {paymentProviderLabel(submission.provider)} Transaction ID{" "}
                  <code className="font-mono">{submission.transaction_id}</code>{" "}
                  from {submission.sender_number} will be marked rejected.
                  The Transaction ID will be free for a corrected
                  re-submission, and the order&apos;s payment status will not
                  change.
                </>
              )}
            </p>
            <input type="hidden" name="submission_id" value={submission.id} />
            <input type="hidden" name="verdict" value={verdict} />
            <FormMessage state={state} />
            <div className="aa-dialog-actions">
              <button
                type="button"
                className="aa-secondary"
                onClick={() => dialog.current?.close()}
              >
                Cancel
              </button>
              <SubmitButton pendingLabel={verdict === "verified" ? "Verifying…" : "Rejecting…"}>
                {verdict === "verified" ? "Confirm verification" : "Confirm rejection"}
              </SubmitButton>
            </div>
          </form>
        ) : null}
      </dialog>
    </Card>
  );
}
