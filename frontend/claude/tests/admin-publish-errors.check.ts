import { describe, it, expect } from "vitest";
import { humanizePublishError } from "../src/lib/admin/publication-errors";

describe("humanizePublishError (Batch 0: plain publish refusals)", () => {
  it("names the missing category and its form section", () => {
    const mapped = humanizePublishError(
      "Product is not ready to publish: category",
    );
    expect(mapped.text).toContain("Category is missing");
    expect(mapped.text).toContain("Basic details");
    expect(mapped.section).toBe("section-basic");
  });
  it("explains a hidden category differently from a missing one", () => {
    const mapped = humanizePublishError(
      "Product is not ready to publish: visible category",
    );
    expect(mapped.text).toContain("hidden");
    expect(mapped.section).toBe("section-basic");
  });
  it("maps every RPC token to a sentence and links the first one", () => {
    const mapped = humanizePublishError(
      "Product is not ready to publish: description, image, active priced variant, stock",
    );
    expect(mapped.text).toContain("Description is missing");
    expect(mapped.text).toContain("Add at least one photo");
    expect(mapped.text).toContain("active variant");
    expect(mapped.text).toContain("No stock is available");
    expect(mapped.section).toBe("section-basic");
  });
  it("leaves non-publish errors untouched", () => {
    expect(
      humanizePublishError("Product could not be published.").text,
    ).toBe("Product could not be published.");
  });
});
