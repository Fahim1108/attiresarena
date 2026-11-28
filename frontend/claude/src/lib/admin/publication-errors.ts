/**
 * Human-readable publish failures (product-add simplification, Batch 0).
 * The publish RPC raises one comma-joined token list
 * ("Product is not ready to publish: category, image"); this maps each
 * token to a plain sentence naming the form section to fix, and picks
 * the first missing item's section anchor for a tap-to-scroll link.
 * The RPC gates themselves are unchanged — only the wording shown.
 * Pure (no server imports) so tests and client components can use it.
 */
export function humanizePublishError(message: string): {
  text: string;
  section?: string;
} {
  const prefix = "Product is not ready to publish:";
  if (!message.startsWith(prefix)) return { text: message };
  const tokens = message
    .slice(prefix.length)
    .split(",")
    .map((token) => token.trim())
    .filter(Boolean);
  const entries: Record<string, { sentence: string; section: string }> = {
    name: {
      sentence:
        "Product name is missing — enter a name in Basic details, then Publish again.",
      section: "section-basic",
    },
    description: {
      sentence:
        "Description is missing — write a description in Basic details, then Publish again.",
      section: "section-basic",
    },
    category: {
      sentence:
        "Category is missing — choose a category in Basic details, then Publish again.",
      section: "section-basic",
    },
    "visible category": {
      sentence:
        "The chosen category is hidden — pick a visible category in Basic details (or un-hide it in Categories), then Publish again.",
      section: "section-basic",
    },
    image: {
      sentence: "Add at least one photo in Images, then Publish again.",
      section: "section-images",
    },
    "active priced variant": {
      sentence:
        "Add an active variant with a price above ৳0 in Variants, then Publish again.",
      section: "section-variants",
    },
    stock: {
      sentence:
        "No stock is available — set stock for a variant in Variants (or in Inventory), then Publish again.",
      section: "section-variants",
    },
  };
  const mapped = tokens.flatMap((token) => {
    const entry = entries[token];
    return entry ? [entry] : [];
  });
  const first = mapped[0];
  if (!first) return { text: message };
  const text =
    mapped.length === 1
      ? `This product can't be published yet: ${first.sentence}`
      : `This product can't be published yet: ${mapped
          .map((entry) => entry.sentence)
          .join(" ")}`;
  return { text, section: first.section };
}
