import { describe, it, expect, vi, beforeEach } from "vitest";
import {
  assignProductCategories,
  saveProductCategoryAssignment,
  updateCatalogProduct,
} from "../src/lib/admin/catalog-products";

/**
 * Secondary-category save regressions (diagnosed live 2026-12-13):
 * on "tezt shirt", Primary Shirts + Secondary Casual shirt saved the
 * product but reported "?saved=updated&categories=failed" and the
 * secondary reverted to empty — the assign RPC failed silently and the
 * frontend re-read of updated_at could trip the assign RPC's PT409
 * check. Fix: the assign step returns its error detail (logged), and
 * updateCatalogProduct passes the save RPC's returned updated_at to
 * the assign step instead of re-reading the row.
 */

vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("next/navigation", () => ({
  redirect: (path: string) => {
    throw new Error(`REDIRECT:${path}`);
  },
}));
vi.mock("@/services/adapters/published-thrift", () => ({
  readPublishedFeed: async () => {
    throw new Error("feed reads are out of scope for these tests");
  },
  invalidatePublishedFeedCache: () => {},
}));

// Session holder for the update-path test: requireStaff returns
// whatever fake client the test installs here.
const authMocks = vi.hoisted(() => ({
  session: null as unknown,
}));
vi.mock("@/lib/admin/authorization", () => ({
  requireStaff: async () => authMocks.session,
  canViewProductCosts: () => true,
  actionError: (_error: unknown, fallback: string) => ({
    ok: false,
    error: fallback,
  }),
  actionOk: (data: unknown) => ({ ok: true, data }),
}));

type RpcResult = {
  data: unknown;
  error: { code?: string; message: string } | null;
};

type FakeClientOptions = {
  /** Row returned for the updated_at/slug re-read, null = unreadable. */
  revisionRow?: { updated_at: string; slug: string } | null;
  /** Row returned for the category-pair read-back, null = unreadable. */
  pairRow?: { category_id: string | null; secondary_category_id: string | null } | null;
  /** Handler per RPC name; default returns { data: null, error: null }. */
  rpc?: (name: string, args: Record<string, unknown>) => RpcResult;
};

function makeFakeClient(options: FakeClientOptions = {}) {
  const rpcCalls: Array<{ name: string; args: Record<string, unknown> }> =
    [];
  const selectedColumns: string[] = [];
  const rpcHandler =
    options.rpc ??
    (() => ({ data: null, error: null }) as RpcResult);
  const client = {
    rpcCalls,
    selectedColumns,
    rpc: async (name: string, args: Record<string, unknown>) => {
      rpcCalls.push({ name, args });
      return rpcHandler(name, args);
    },
    from: () => {
      let columns = "";
      const builder = {
        select: (selected: string) => {
          columns = selected;
          selectedColumns.push(selected);
          return builder;
        },
        eq: () => builder,
        maybeSingle: async () => {
          if (columns.includes("updated_at")) {
            return {
              data: options.revisionRow ?? null,
              error: options.revisionRow ? null : { message: "not found" },
            };
          }
          return {
            data: options.pairRow ?? null,
            error: options.pairRow ? null : { message: "not found" },
          };
        },
      };
      return builder;
    },
  };
  return client;
}

type ClientParam = Parameters<
  typeof saveProductCategoryAssignment
>[0];

function asClient(fake: ReturnType<typeof makeFakeClient>): ClientParam {
  return fake as unknown as ClientParam;
}

const PRODUCT_ID = "142db6e6-5b68-40b1-9c7e-de468c832118";
const SHIRTS_ID = "0c20da5f-3a66-46c6-bfae-ef0ca443cd2c";
const CASUAL_ID = "79b2cde1-70bb-4be8-8dd8-3b0ee5f7a4a6";

beforeEach(() => {
  vi.restoreAllMocks();
});

describe("assignProductCategories", () => {
  it("returns ok when the assign RPC succeeds", async () => {
    const fake = makeFakeClient({
      revisionRow: { updated_at: "2026-12-13T10:00:00Z", slug: "tezt-shirt" },
    });
    const result = await assignProductCategories(
      asClient(fake),
      PRODUCT_ID,
      SHIRTS_ID,
      CASUAL_ID,
    );
    expect(result).toEqual({ ok: true });
  });

  it("returns the RPC error detail instead of a bare failure", async () => {
    const fake = makeFakeClient({
      revisionRow: { updated_at: "2026-12-13T10:00:00Z", slug: "tezt-shirt" },
      rpc: (name) =>
        name === "admin_assign_product_categories"
          ? {
              data: null,
              error: { code: "PT409", message: "Product changed; reload" },
            }
          : { data: null, error: null },
    });
    const result = await assignProductCategories(
      asClient(fake),
      PRODUCT_ID,
      SHIRTS_ID,
      CASUAL_ID,
    );
    expect(result.ok).toBe(false);
    expect(result.code).toBe("PT409");
    expect(result.message).toBe("Product changed; reload");
  });

  it("skips the revision re-read when expectedUpdatedAt is provided", async () => {
    const fake = makeFakeClient({
      revisionRow: { updated_at: "2026-12-13T09:00:00Z", slug: "tezt-shirt" },
    });
    await assignProductCategories(
      asClient(fake),
      PRODUCT_ID,
      SHIRTS_ID,
      CASUAL_ID,
      "2026-12-13T10:00:00Z",
    );
    expect(fake.selectedColumns).not.toContain("updated_at,slug");
    const assignCall = fake.rpcCalls.find(
      (call) => call.name === "admin_assign_product_categories",
    );
    expect(assignCall?.args.expected_updated_at).toBe(
      "2026-12-13T10:00:00Z",
    );
  });
});

describe("saveProductCategoryAssignment", () => {
  it("assign ok → saved", async () => {
    const fake = makeFakeClient({
      revisionRow: { updated_at: "2026-12-13T10:00:00Z", slug: "tezt-shirt" },
    });
    const outcome = await saveProductCategoryAssignment(
      asClient(fake),
      PRODUCT_ID,
      SHIRTS_ID,
      CASUAL_ID,
    );
    expect(outcome).toBe("saved");
  });

  it("assign fails (PT409) + stored pair matches → saved (read-back rescue)", async () => {
    const fake = makeFakeClient({
      revisionRow: { updated_at: "2026-12-13T10:00:00Z", slug: "tezt-shirt" },
      pairRow: { category_id: SHIRTS_ID, secondary_category_id: CASUAL_ID },
      rpc: (name) =>
        name === "admin_assign_product_categories"
          ? {
              data: null,
              error: { code: "PT409", message: "Product changed; reload" },
            }
          : { data: null, error: null },
    });
    const outcome = await saveProductCategoryAssignment(
      asClient(fake),
      PRODUCT_ID,
      SHIRTS_ID,
      CASUAL_ID,
    );
    expect(outcome).toBe("saved");
  });

  it("assign fails + stored pair differs → failed, and the error is logged", async () => {
    const errorSpy = vi
      .spyOn(console, "error")
      .mockImplementation(() => {});
    const fake = makeFakeClient({
      revisionRow: { updated_at: "2026-12-13T10:00:00Z", slug: "tezt-shirt" },
      pairRow: { category_id: SHIRTS_ID, secondary_category_id: null },
      rpc: (name) =>
        name === "admin_assign_product_categories"
          ? {
              data: null,
              error: { code: "PT409", message: "Product changed; reload" },
            }
          : { data: null, error: null },
    });
    const outcome = await saveProductCategoryAssignment(
      asClient(fake),
      PRODUCT_ID,
      SHIRTS_ID,
      CASUAL_ID,
    );
    expect(outcome).toBe("failed");
    expect(errorSpy).toHaveBeenCalledWith(
      "[catalog] category assignment RPC failed",
      expect.objectContaining({ productId: PRODUCT_ID, code: "PT409" }),
    );
  });

  it("assign fails + read-back unreadable → unverified", async () => {
    const fake = makeFakeClient({
      revisionRow: { updated_at: "2026-12-13T10:00:00Z", slug: "tezt-shirt" },
      pairRow: null,
      rpc: (name) =>
        name === "admin_assign_product_categories"
          ? {
              data: null,
              error: { code: "PT409", message: "Product changed; reload" },
            }
          : { data: null, error: null },
    });
    const outcome = await saveProductCategoryAssignment(
      asClient(fake),
      PRODUCT_ID,
      SHIRTS_ID,
      CASUAL_ID,
    );
    expect(outcome).toBe("unverified");
  });
});

describe("updateCatalogProduct passes the save RPC timestamp to the assign step", () => {
  it("assigns with the updated_at returned by admin_update_product, not the form value", async () => {
    const fake = makeFakeClient({
      rpc: (name) => {
        if (name === "admin_update_product") {
          return { data: "2026-12-13T10:00:00.000Z", error: null };
        }
        if (name === "admin_assign_product_categories") {
          return { data: "2026-12-13T10:00:01.000Z", error: null };
        }
        return { data: null, error: null };
      },
    });
    authMocks.session = {
      client: fake,
      user: { id: "owner-1" },
    };

    const form = new FormData();
    form.set("id", PRODUCT_ID);
    // Stale form timestamp: the assign step must NOT use this value.
    form.set("updated_at", "2026-12-13T09:00:00.000Z");
    form.set("name", "tezt shirt");
    form.set("slug", "tezt-shirt");
    form.set("status", "archived");
    form.set("category_id", SHIRTS_ID);
    form.set("secondary_category_id", CASUAL_ID);
    form.set("base_price", "499");
    form.set("base_stock", "1");

    await expect(
      updateCatalogProduct(
        { ok: false, error: "" },
        form,
      ),
    ).rejects.toThrow("REDIRECT:/admin/catalog/products/142db6e6-5b68-40b1-9c7e-de468c832118?saved=updated");

    const assignCall = fake.rpcCalls.find(
      (call) => call.name === "admin_assign_product_categories",
    );
    expect(assignCall).toBeDefined();
    expect(assignCall?.args.expected_updated_at).toBe(
      "2026-12-13T10:00:00.000Z",
    );
    // No re-read of the row happened on the update path.
    expect(fake.selectedColumns).not.toContain("updated_at,slug");
  });
});
