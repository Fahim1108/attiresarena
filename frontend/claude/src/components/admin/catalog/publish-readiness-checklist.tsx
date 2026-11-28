import Link from "next/link";
import type { ReadinessCheck } from "@/lib/admin/product-readiness";

/**
 * Publish-readiness checklist (product-add simplification, Batch 0).
 * Advisory only — the publish RPC stays the authority. Each missing
 * row links to the form section that fixes it.
 */
const SECTION_FOR_KEY: Record<string, { id: string; label: string }> = {
  name: { id: "section-basic", label: "Basic details" },
  description: { id: "section-basic", label: "Basic details" },
  category: { id: "section-basic", label: "Basic details" },
  images: { id: "section-images", label: "Images" },
  sku: { id: "section-variants", label: "Variants" },
  stock: { id: "section-variants", label: "Variants" },
};

export function PublishReadinessChecklist({
  checks,
}: {
  checks: ReadinessCheck[];
}) {
  const allOk = checks.every((check) => check.ok !== false);
  return (
    <div>
      <p className="aa-muted">
        {allOk
          ? "This product meets every publish requirement."
          : "Fix the items below, then Publish."}
      </p>
      <ul className="aa-publish-checklist">
        {checks.map((check) => {
          const section = SECTION_FOR_KEY[check.key];
          const state =
            check.ok === true
              ? "ok"
              : check.ok === false
                ? "missing"
                : "unknown";
          const mark =
            check.ok === true ? "✓" : check.ok === false ? "✗" : "?";
          return (
            <li key={check.key} data-state={state}>
              <span
                aria-hidden="true"
                className="aa-publish-checklist__mark"
              >
                {mark}
              </span>
              <span>
                <strong>{check.label}</strong>
                {check.ok === false ? (
                  <small>
                    {check.hint}
                    {section ? (
                      <>
                        {" "}
                        <Link href={`#${section.id}`}>
                          Go to {section.label}
                        </Link>
                      </>
                    ) : null}
                  </small>
                ) : null}
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
