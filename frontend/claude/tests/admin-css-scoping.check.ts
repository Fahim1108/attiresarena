import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";

/**
 * Admin speed trim (2026-11-28): login.css / invoice.css used to ship on
 * every admin page via the admin layout; they now load only on the pages
 * that use them (auth pages / order detail). Static checks pin the wiring.
 *
 * NOTE: an earlier version of this trim also gated GA / Meta Pixel / owner
 * custom code off /admin via a MarketingGate. The owner asked for that
 * part to be reverted (2026-11-28): GA and Pixel stay exactly as before,
 * loading on admin pages too. Only the CSS scoping remains.
 */

function read(path: string): string {
  return readFileSync(new URL(path, import.meta.url), "utf8");
}

const adminLayout = read("../src/app/admin/layout.tsx");

describe("admin CSS loads only where it is used", () => {
  it("admin layout no longer imports login.css or invoice.css", () => {
    // (The file's comment names them to say where they moved to — assert
    // on the import statements, not the words.)
    expect(adminLayout).not.toContain('import "./login.css";');
    expect(adminLayout).not.toContain('import "./invoice.css";');
    // The shared admin CSS stays: design system + panel + workspace.
    expect(adminLayout).toContain('import "./admin-ds.css";');
    expect(adminLayout).toContain('import "./admin-panel.css";');
  });

  it("the four auth pages import login.css (the only .aa-login-* users)", () => {
    for (const page of ["sign-in", "mfa", "reset-password", "accept-invite"]) {
      expect(read(`../src/app/admin/${page}/page.tsx`)).toContain(
        'import "../login.css";',
      );
    }
  });

  it("the order detail page imports invoice.css (the only invoice user)", () => {
    expect(
      read(
        "../src/app/admin/(workspace)/sales/orders/[id]/page.tsx",
      ),
    ).toContain('import "../../../../invoice.css";');
  });
});

describe("root layout still loads marketing scripts ungated", () => {
  it("renders GA / Pixel / custom code with no gate in between", () => {
    const rootLayout = read("../src/app/layout.tsx");
    expect(rootLayout).not.toContain("MarketingGate");
    expect(rootLayout).toContain("<MarketingScripts");
    expect(rootLayout).toContain('label="header"');
    expect(rootLayout).toContain('label="footer"');
  });
});
