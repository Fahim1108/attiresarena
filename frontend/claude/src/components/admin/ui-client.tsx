"use client";

import { useEffect, useId, useRef, useState } from "react";
import { useActionState } from "react";
import { useFormStatus } from "react-dom";
import { useRouter } from "next/navigation";
import type { AdminActionResult } from "@/lib/admin/authorization";

/**
 * BUTTON STANDARD (Admin Panel v2, owner item 6). Every admin surface
 * follows this; other builders use these primitives instead of inventing
 * their own buttons:
 *
 * 1. Every button is ALWAYS VISIBLE with a CLEAR TEXT LABEL. Never a
 *    hover-reveal-only label, never an icon-only button without an
 *    accessible name.
 * 2. Danger (red) styling is ONLY for destructive actions, and every
 *    destructive action goes through <ConfirmSubmit> with a specific
 *    confirm label ("Delete banner", not "Confirm"). Never use red for
 *    emphasis, navigation, or ordinary submits.
 * 3. Submits use <SubmitButton> (or the explicit <DangerSubmitButton>
 *    variant inside a confirmation dialog): the button disables itself
 *    while the action runs and shows a pending label ending in "…".
 * 4. Navigation uses <Link>, never a button with an onClick navigation.
 *    Actions use <button type="button"|"submit">, never a div onClick.
 */

/**
 * Move keyboard focus to the first invalid field in a form after a failed
 * submit, so keyboard and screen-reader users land on the first problem
 * instead of the top of the page. No-op when the form has no invalid
 * field. Call from an effect that watches the action state.
 */
export function focusFirstInvalid(form: HTMLFormElement | null): void {
  if (!form) return;
  const invalid = form.querySelector<HTMLElement>("[aria-invalid='true']");
  if (invalid) invalid.focus();
}

/** Submit button that disables itself while its form action runs. */
export function SubmitButton({
  children,
  pendingLabel = "Saving…",
  className = "aa-button",
  danger = false,
  disabled = false,
  ariaLabel,
}: {
  children: React.ReactNode;
  pendingLabel?: string;
  className?: string;
  /**
   * Kept for existing callers. New code uses the explicit
   * <DangerSubmitButton> variant instead of this boolean.
   */
  danger?: boolean;
  /** Extra disable reason on top of the pending state (e.g. already first). */
  disabled?: boolean;
  ariaLabel?: string;
}) {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      disabled={pending || disabled}
      className={className}
      data-danger={danger || undefined}
      aria-label={ariaLabel}
    >
      {pending ? pendingLabel : children}
    </button>
  );
}

/**
 * Explicit destructive-submit variant (confirmation dialogs only — see
 * the button standard above). Same pending behavior as SubmitButton,
 * always danger-styled, so call sites read as what they are.
 */
export function DangerSubmitButton({
  children,
  pendingLabel = "Working…",
  className = "aa-button",
}: {
  children: React.ReactNode;
  pendingLabel?: string;
  className?: string;
}) {
  return (
    <SubmitButton pendingLabel={pendingLabel} className={className} danger>
      {children}
    </SubmitButton>
  );
}

/** Renders the outcome of a Server Action returned via useActionState. */
export function FormMessage({ state }: { state: AdminActionResult | null }) {
  if (!state) return null;
  if (state.ok) {
    return (
      <p role="status" className="aa-notice aa-notice--success">
        {state.message}
      </p>
    );
  }
  return (
    <p role="alert" className="aa-notice aa-notice--error">
      {state.error}
    </p>
  );
}

/** Shape of every admin Server Action used with useActionState. */
export type RowAction = (
  prev: AdminActionResult | null,
  formData: FormData,
) => Promise<AdminActionResult>;

/**
 * One small row action (toggle, move, activate) inside a list table.
 * Renders its own form plus the action outcome inline, so a failed
 * action never looks like a successful one. The message stays with
 * the row until the next action on that row replaces it.
 *
 * Toggle feedback (admin full-test 2026-12-17: banner/widget toggles
 * stayed "Working…" until a manual reload, though the state had
 * changed): the button's pending label used to come only from
 * useFormStatus, which stays pending until the post-action RSC
 * refresh commits — so a slow or stalled refresh left the button
 * stuck on "Working…". Two guards now decouple the button from that
 * refresh: (1) an optional optimisticLabel flips the button to the
 * expected new state the moment the form is submitted, and stays
 * until the server-rendered label catches up; on an error it reverts
 * to the true label. (2) once the action reports back successfully,
 * router.refresh() re-reads the list from the server, so the badge
 * and label update even if the action's own revalidatePath refresh
 * did not reach the client.
 */
export function RowActionForm({
  action,
  fields,
  buttonLabel,
  ariaLabel,
  disabled = false,
  pendingLabel = "Working…",
  optimisticLabel,
}: {
  action: RowAction;
  fields: Record<string, string>;
  buttonLabel: string;
  ariaLabel?: string;
  disabled?: boolean;
  pendingLabel?: string;
  /**
   * Label for the state the action will produce (e.g. "Show" when the
   * button now reads "Hide"). Shown optimistically from submit until
   * the server-rendered label catches up. Omit for actions whose
   * result label cannot be known up front (e.g. Up/Down moves).
   */
  optimisticLabel?: string;
}) {
  const router = useRouter();
  const [state, formAction] = useActionState(action, null);
  // Label submitted optimistically, if any. It is DERIVED into the shown
  // label below (never synced back with setState in an effect): it shows
  // while the server-rendered label still reads the old state, and
  // disappears the moment the server label catches up — or immediately
  // when the action reports an error.
  const [submittedLabel, setSubmittedLabel] = useState<string | null>(null);
  // Refresh the list once the action settles successfully; without
  // this the row can keep showing the old badge/label when the
  // action's revalidatePath refresh stalls.
  useEffect(() => {
    if (state === null || !state.ok) return;
    router.refresh();
  }, [state, router]);
  const showOptimistic =
    submittedLabel !== null &&
    (state === null || state.ok) &&
    buttonLabel !== submittedLabel;
  const shownLabel = showOptimistic && submittedLabel !== null ? submittedLabel : buttonLabel;
  return (
    <>
      <form
        action={formAction}
        method="post"
        style={{ display: "inline" }}
        onSubmit={() => {
          if (optimisticLabel !== undefined) setSubmittedLabel(optimisticLabel);
        }}
      >
        {Object.entries(fields).map(([name, value]) => (
          <input key={name} type="hidden" name={name} value={value} />
        ))}
        <SubmitButton
          pendingLabel={showOptimistic && submittedLabel !== null ? submittedLabel : pendingLabel}
          className="aa-row-action"
          disabled={disabled}
          ariaLabel={ariaLabel}
        >
          {shownLabel}
        </SubmitButton>
      </form>
      <FormMessage state={state} />
    </>
  );
}

/**
 * Destructive action guarded by a confirmation dialog. Renders its own form,
 * so it must not be nested inside another <form>. The outcome is shown
 * inline next to the button once the dialog closes: on failure the row
 * stays and the error is visible; on success the row usually disappears
 * with the refresh, which is itself the confirmation.
 */
export function ConfirmSubmit({
  action,
  fields,
  buttonLabel,
  ariaLabel,
  confirmTitle,
  confirmBody,
  confirmLabel = "Confirm",
  pendingLabel = "Working…",
}: {
  action: RowAction;
  fields: Record<string, string>;
  buttonLabel: string;
  ariaLabel?: string;
  confirmTitle: string;
  confirmBody: string;
  confirmLabel?: string;
  pendingLabel?: string;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  const bodyId = useId();
  const [state, formAction] = useActionState(action, null);
  // Close the dialog once the action reports back, so the inline
  // outcome below the button is visible instead of hidden behind it.
  useEffect(() => {
    if (state !== null) dialog.current?.close();
  }, [state]);
  return (
    <>
      <button
        type="button"
        className="aa-row-action aa-row-action--danger"
        aria-label={ariaLabel}
        onClick={() => {
          setOpen(true);
          dialog.current?.showModal();
        }}
      >
        {buttonLabel}
      </button>
      <FormMessage state={state} />
      <dialog
        ref={dialog}
        className="aa-dialog"
        onClose={() => setOpen(false)}
        aria-label={confirmTitle}
        aria-describedby={bodyId}
      >
        {open ? (
          <form action={formAction} method="post">
            <h2>{confirmTitle}</h2>
            <p id={bodyId}>{confirmBody}</p>
            {Object.entries(fields).map(([name, value]) => (
              <input key={name} type="hidden" name={name} value={value} />
            ))}
            <div className="aa-dialog-actions">
              <button
                type="button"
                className="aa-secondary"
                onClick={() => dialog.current?.close()}
              >
                Cancel
              </button>
              <DangerSubmitButton pendingLabel={pendingLabel}>
                {confirmLabel}
              </DangerSubmitButton>
            </div>
          </form>
        ) : null}
      </dialog>
    </>
  );
}
