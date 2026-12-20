import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const infoPage = readFileSync(
  join(dirname(fileURLToPath(import.meta.url)), "..", "src", "components", "info", "InfoPage.tsx"),
  "utf8",
);

/**
 * Support hours, owner decision 2026-12-20 (phone screenshot of the
 * privacy-policy "Need help?" card): the team is available 24/7, not
 * Saturday to Thursday 10 AM – 8 PM. The HelpAside card is shared by
 * the FAQ and policy pages, so one line covers them all.
 */
describe("support hours are 24/7", () => {
  it("HelpAside says the team is available 24/7", () => {
    expect(infoPage).toContain("Our team is available 24/7.");
  });

  it("no limited-hours wording remains anywhere in the shared card", () => {
    expect(infoPage).not.toContain("Saturday to Thursday");
    expect(infoPage).not.toContain("10 AM");
    expect(infoPage).not.toContain("8 PM");
  });
});
