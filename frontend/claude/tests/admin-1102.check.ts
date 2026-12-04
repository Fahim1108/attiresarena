import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

/**
 * Admin Error 1102 / loading guards (2026-12-04, live Owner evidence:
 * dashboard + products intermittently showed Cloudflare Error 1102
 * "Worker exceeded resource limits", then loaded on reload; a Store
 * Settings sidebar click from Products twice did not navigate; a
 * Hidden banner's edit form showed "Visible on the storefront"
 * checked).
 *
 * Structural pins, same style as tests/admin-speed.check.ts:
 * 1. Sidebar nav links must not prefetch — each prefetch runs the
 *    proxy auth check, the workspace layout session + pending count
 *    and the root-layout storefront reads on the Workers Free CPU
 *    budget, ~25 per admin page load.
 * 2. Product-list thumbnails and dashboard seller covers are signed
 *    in ONE batched createSignedUrls request, never one request
 *    per row.
 * 3. The banner edit form is keyed by banner id (and the add form
 *    by "new") so uncontrolled defaultValue/defaultChecked state
 *    never carries over between add and edit on client navigation.
 */

function readSource(relativePath: string): string {
  return readFileSync(
    fileURLToPath(new URL(`../${relativePath}`, import.meta.url)),
    "utf8",
  );
}

describe("admin sidebar does not prefetch", () => {
  it("nav links carry prefetch={false}", () => {
    const shell = readSource("src/components/admin/access/AdminShell.tsx");
    expect(shell).toContain("prefetch={false}");
  });
});

describe("admin thumbnails sign in one batch", () => {
  it("product list uses createSignedUrls, not per-row createSignedUrl", () => {
    const source = readSource("src/lib/admin/catalog-products.ts");
    expect(source).toContain(".createSignedUrls(thumbnailPaths, 120)");
    expect(source).not.toContain(".createSignedUrl(");
  });

  it("dashboard covers use createSignedUrls, not per-row createSignedUrl", () => {
    const source = readSource("src/lib/admin/dashboard.ts");
    expect(source).toContain(".createSignedUrls(coverPaths, 120)");
    expect(source).not.toContain(".createSignedUrl(");
  });
});

describe("banner form state cannot carry over", () => {
  it("edit form is keyed by banner id and add form by new", () => {
    const page = readSource(
      "src/app/admin/(workspace)/content/banners/page.tsx",
    );
    expect(page).toContain("key={editing.id}");
    expect(page).toContain('key="new"');
  });
});
