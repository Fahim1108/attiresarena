import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { isNormalizedOrder, moveIdInOrder } from "../src/lib/admin/catalog-variants";

/**
 * Admin full-test findings, group A (live test 2026-12-17).
 * Source assertions pin the UI wiring; behaviour is covered by the
 * server-action tests in admin-row-action-feedback.check.ts.
 */

function source(path: string): string {
  return readFileSync(fileURLToPath(new URL(path, import.meta.url)), "utf8");
}

describe("finding 1: row-action toggles refresh without a reload", () => {
  it("RowActionForm refreshes the route once the action settles", () => {
    const uiClient = source("../src/components/admin/ui-client.tsx");
    expect(uiClient).toContain('import { useRouter } from "next/navigation"');
    expect(uiClient).toContain("router.refresh()");
  });

  it("RowActionForm flips the button to the expected state on submit and reverts on error", () => {
    const uiClient = source("../src/components/admin/ui-client.tsx");
    expect(uiClient).toContain("optimisticLabel");
    expect(uiClient).toContain("setSubmittedLabel(optimisticLabel)");
    // The optimistic label is derived, and hidden again when the action
    // reports an error (state.ok false) or the server label catches up.
    expect(uiClient).toContain("(state === null || state.ok)");
    expect(uiClient).toContain("buttonLabel !== submittedLabel");
  });

  it("banner, widget and redirect toggles pass the flipped label", () => {
    expect(source("../src/components/admin/content/banner-list.tsx")).toContain(
      'optimisticLabel={banner.visible ? "Show" : "Hide"}',
    );
    expect(source("../src/components/admin/content/widget-list.tsx")).toContain(
      'optimisticLabel={widget.active ? "Activate" : "Deactivate"}',
    );
    expect(source("../src/components/admin/system/redirect-list.tsx")).toContain(
      'optimisticLabel={redirect.active ? "Enable" : "Disable"}',
    );
  });
});

describe("finding 2: category reorder renumbering is intended normalisation", () => {
  it("treats 0-based positions as normalized and 1-based as not", () => {
    // Live test 2026-12-17: reorder renumbered siblings 1-6 -> 0-5.
    // sort_position is only ever ORDER BY'd, so the renumber is the
    // intended 0..n-1 normalisation, not a bug — but it must preserve
    // the exact display order.
    const oneBased = [1, 2, 3, 4, 5, 6].map((sort_position, i) => ({
      id: `c${i + 1}`,
      parent_id: null,
      sort_position,
    }));
    const ids = oneBased.map((node) => node.id);
    expect(isNormalizedOrder(oneBased, ids)).toBe(false);
    const zeroBased = [0, 1, 2, 3, 4, 5].map((sort_position, i) => ({
      id: `c${i + 1}`,
      parent_id: null,
      sort_position,
    }));
    expect(isNormalizedOrder(zeroBased, ids)).toBe(true);
  });

  it("reorder preserves the exact sibling order (only the moved id swaps)", () => {
    expect(moveIdInOrder(["a", "b", "c", "d", "e", "f"], "c", -1)).toEqual([
      "a", "c", "b", "d", "e", "f",
    ]);
    expect(moveIdInOrder(["a", "b", "c", "d", "e", "f"], "c", 1)).toEqual([
      "a", "b", "d", "c", "e", "f",
    ]);
  });
});

describe("finding 3: Contacted is reachable, pending Revive is gone", () => {
  it("the recovery schema accepts contacted (DB trigger + RPC already did)", () => {
    const incomplete = source("../src/lib/admin/incomplete.ts");
    expect(incomplete).toContain('z.enum(["lost", "pending", "contacted"])');
    expect(incomplete).toContain("RECOVERY_STAFF_NOTE_CONTACTED");
  });

  it("detail page offers Contacted on pending rows, Revive only on lost rows", () => {
    const actions = source("../src/components/admin/sales/RecoveryActions.tsx");
    expect(actions).toContain("Mark as Contacted");
    expect(actions).toContain('const showRevived = currentRecovery === "lost";');
    expect(actions).toContain('const showContacted = currentRecovery === "pending";');
    expect(actions).not.toContain('currentRecovery === "lost" || currentRecovery === "pending"');
  });

  it("list rows offer Contacted on pending rows, Revive only on lost rows", () => {
    const cell = source("../src/components/admin/sales/RecoveryCell.tsx");
    expect(cell).toContain('value="contacted"');
    expect(cell).toContain('const showRevived = currentRecovery === "lost";');
    expect(cell).toContain('const showContacted = currentRecovery === "pending";');
  });
});

describe("finding 4: theme customize has a way back", () => {
  it("CustomizeForm offers Reset to defaults (local revert, saved only on Save)", () => {
    const form = source("../src/components/admin/settings/customize-forms.tsx");
    expect(form).toContain("Reset to defaults");
    expect(form).toContain("DEFAULT_CUSTOMIZE_TYPOGRAPHY");
    expect(form).toContain("DEFAULT_CUSTOMIZE_BUTTONS");
  });
});
