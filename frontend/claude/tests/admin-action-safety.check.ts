import { describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

/**
 * Safety net for admin Server Actions (Workers Free 10 ms CPU): an
 * unexpected throw inside an action must become the caller's fallback
 * value instead of the admin error boundary, while Next.js control-flow
 * throws (redirect / notFound) still propagate so auth redirects work.
 * runAdminAction / isNextControlFlowError / safeRevalidatePath are pure
 * enough to test without a database; the supabase module is stubbed so
 * the authorization import graph loads in vitest.
 */
vi.mock("@/lib/admin/supabase", () => ({
  adminClient: async () => {
    throw new Error("no database in admin-action-safety tests");
  },
  adminConfiguration: () => null,
}));

import { isNextControlFlowError, runAdminAction, safeRevalidatePath } from "../src/lib/admin/authorization";

function nextError(digest: string): Error {
  return Object.assign(new Error("control flow"), { digest });
}

describe("isNextControlFlowError", () => {
  it("recognises redirect and not-found digests", () => {
    expect(isNextControlFlowError(nextError("NEXT_REDIRECT"))).toBe(true);
    expect(isNextControlFlowError(nextError("NEXT_NOT_FOUND"))).toBe(true);
  });

  it("rejects plain errors, other digests and non-errors", () => {
    expect(isNextControlFlowError(new Error("boom"))).toBe(false);
    expect(isNextControlFlowError(nextError("NEXT_HYDRATION"))).toBe(false);
    expect(isNextControlFlowError("NEXT_REDIRECT")).toBe(false);
    expect(isNextControlFlowError(null)).toBe(false);
    expect(isNextControlFlowError(undefined)).toBe(false);
  });
});

describe("runAdminAction", () => {
  it("returns the action result on success", async () => {
    await expect(runAdminAction(async () => "done", "fallback")).resolves.toBe("done");
  });

  it("returns the fallback instead of throwing on an unexpected error", async () => {
    await expect(
      runAdminAction(
        async () => {
          throw new Error("Unable to verify staff session.");
        },
        "fallback",
      ),
    ).resolves.toBe("fallback");
  });

  it("re-throws Next.js control-flow errors (auth redirects must survive)", async () => {
    await expect(
      runAdminAction(async () => {
        throw nextError("NEXT_REDIRECT");
      }, "fallback"),
    ).rejects.toThrow("control flow");
    await expect(
      runAdminAction(async () => {
        throw nextError("NEXT_NOT_FOUND");
      }, "fallback"),
    ).rejects.toThrow("control flow");
  });
});

describe("safeRevalidatePath", () => {
  it("never throws, even outside a request scope", () => {
    expect(() => safeRevalidatePath("/admin/sales/orders")).not.toThrow();
    expect(safeRevalidatePath("/admin/sales/orders")).toBeUndefined();
  });
});

describe("sales actions run through the safety net (source pins)", () => {
  const root = join(dirname(fileURLToPath(import.meta.url)), "..");
  const read = (path: string) => readFileSync(join(root, path), "utf8");

  it("every wrapped action delegates its body to an inner function via runAdminAction", () => {
    const wrapped: [string, string[]][] = [
      ["src/lib/admin/incomplete.ts", ["setRecoveryStatusInner"]],
      [
        "src/lib/admin/orders.ts",
        [
          "transitionOrderInner",
          "setPaymentStatusInner",
          "verifyPaymentSubmissionInner",
          "bulkTransitionOrdersInner",
          "exportOrdersCsvInner",
          "previewStaleOrderSweepInner",
          "runStaleOrderSweepInner",
        ],
      ],
      ["src/lib/admin/customers.ts", ["blockCustomerInner", "unblockCustomerInner", "exportCustomersCsvInner"]],
      ["src/lib/admin/courier.ts", ["sendOrderToCourierInner"]],
    ];
    for (const [path, inners] of wrapped) {
      const source = read(path);
      expect(source).toContain("runAdminAction(");
      for (const inner of inners) expect(source).toContain(inner);
    }
  });

  it("no wrapped action file calls bare revalidatePath (failures there must not fail the mutation)", () => {
    for (const path of [
      "src/lib/admin/incomplete.ts",
      "src/lib/admin/orders.ts",
      "src/lib/admin/customers.ts",
      "src/lib/admin/courier.ts",
    ]) {
      expect(read(path)).not.toContain("revalidatePath(");
    }
  });

  it("the courier fallback never claims no parcel was created", () => {
    const source = read("src/lib/admin/courier.ts");
    expect(source).toContain("Check the Steadfast portal before trying again");
    // The only "No parcel was created" claims are the pre-booking
    // refusal paths, before any provider call.
    const fallbackLine = source
      .split("\n")
      .find((line) => line.includes("could not be confirmed"));
    expect(fallbackLine).not.toContain("No parcel was created");
  });
});
