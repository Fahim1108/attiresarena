"use client";

import { useMemo, useState } from "react";
import { canonicalSize } from "@/lib/catalogue-dimensions";
import { SIZE_OPTIONS } from "@/lib/admin/constants";
import {
  MAIN_SIZES_DEFAULT_COLOR,
  MAX_VARIANTS_PER_PRODUCT,
  type MainSizeRowInput,
} from "@/lib/admin/catalog-variants";

interface MainSizeDraft {
  key: string;
  size: string;
  stock: string;
}

function toRowInput(draft: MainSizeDraft): MainSizeRowInput {
  const stock = /^\d{1,9}$/.test(draft.stock.trim())
    ? Number.parseInt(draft.stock.trim(), 10)
    : -1;
  return { size: draft.size.trim(), stock };
}

/**
 * Main-level sizes editor. Serializes its rows into the hidden
 * `main_sizes_json` field the product Server Action expands into
 * ordinary variant rows (materialization — see catalog-variants.ts),
 * so customers can select a size without any variant added below.
 *
 * No pre-fill on edit (coordinator decision OQ-5): rows added here are
 * always NEW sizes. A size that already exists under Variants must be
 * edited there; the server reports it as a field error here instead of
 * creating a duplicate. Each size carries its own stock, set per row.
 *
 * Live duplicate guard (product-add simplification, Batch 0): a row
 * whose (size, main color) pair already exists as a saved variant — or
 * repeats another row here — shows an inline note and is left out of
 * the submitted sizes, so the duplicate never reaches the server and
 * no submit-time error appears. The size field stays editable so a
 * typo can be fixed; clearing the clash re-enables the row.
 */
export function MainSizesEditor({
  fieldError,
  colorError,
  existingVariants,
}: {
  fieldError?: string;
  colorError?: string;
  /** Saved variants (size + color) already on this product. */
  existingVariants?: { size: string; color: string }[];
}) {
  const [rows, setRows] = useState<MainSizeDraft[]>([]);
  const [nextKey, setNextKey] = useState(1);
  const [mainColor, setMainColor] = useState(MAIN_SIZES_DEFAULT_COLOR);

  /** Per-row duplicate note, or null: a row whose (size, main color)
      pair already exists as a saved variant, or repeats another row
      here. Duplicate rows are left out of the submitted sizes, so the
      duplicate never reaches the server and no submit-time error
      appears. */
  const duplicates = useMemo(() => {
    const map = new Map<string, string | null>();
    const seen = new Set<string>();
    for (const row of rows) {
      const size = row.size.trim();
      let note: string | null = null;
      if (size !== "") {
        if (
          (existingVariants ?? []).some(
            (variant) =>
              variant.size === size && variant.color === mainColor.trim(),
          )
        ) {
          note = `Size ${size} already added — edit it in Variants.`;
        } else if (seen.has(size)) {
          note = `Size ${size} is already listed here.`;
        }
        seen.add(size);
      }
      map.set(row.key, note);
    }
    return map;
  }, [rows, mainColor, existingVariants]);

  const serialized = useMemo(
    () =>
      JSON.stringify(
        rows
          .filter((row) => duplicates.get(row.key) == null)
          .map(toRowInput),
      ),
    [rows, duplicates],
  );

  const updateRow = (key: string, patch: Partial<MainSizeDraft>) => {
    setRows((current) =>
      current.map((row) => (row.key === key ? { ...row, ...patch } : row)),
    );
  };

  const addRow = () => {
    if (rows.length >= MAX_VARIANTS_PER_PRODUCT) return;
    const key = `size-${nextKey}`;
    setNextKey((n) => n + 1);
    setRows((current) => [...current, { key, size: "", stock: "1" }]);
  };

  return (
    <div>
      <p className="aa-muted">
        Add sizes and stock.
      </p>
      <div className="aa-form-grid">
        <div className="aa-field">
          <label htmlFor="main-color">Main color</label>
          <input
            id="main-color"
            name="main_color"
            value={mainColor}
            onChange={(e) => setMainColor(e.target.value)}
            maxLength={80}
            autoComplete="off"
            spellCheck={false}
            aria-invalid={colorError ? true : undefined}
            aria-describedby={colorError ? "main-color-error" : undefined}
            placeholder="e.g. Standard…"
          />
          <p className="aa-hint">
            The color shown for these sizes. Needed only when sizes are
            listed here.
          </p>
          {colorError ? (
            <p
              role="alert"
              id="main-color-error"
              className="aa-notice aa-notice--error"
            >
              {colorError}
            </p>
          ) : null}
        </div>
      </div>

      <input type="hidden" name="main_sizes_json" value={serialized} />
      {fieldError ? (
        <p role="alert" id="main-sizes-error" className="aa-notice aa-notice--error">
          {fieldError}
        </p>
      ) : null}

      {rows.length === 0 ? (
        <p className="aa-muted">
          No sizes yet. Add a size below, or leave this empty and use
          Variants.
        </p>
      ) : null}

      <div style={{ display: "grid", gap: "0.75rem" }}>
        {rows.map((row, index) => {
          const duplicate = duplicates.get(row.key) ?? null;
          // Non-selectable size (admin-findings C, 2026-12-17): same
          // trap as the variant editor — main sizes materialize into
          // ordinary variants, and the shop only sells canonical
          // apparel sizes (S–10XL) once the product has one. A
          // non-canonical size here can never be selected or bought,
          // while its stock still counts in the product list. Saved
          // variants count toward "has a canonical size" too. "One
          // Size" is exempt (documented non-apparel fallback).
          const hasCanonicalSize =
            rows.some((r) => canonicalSize(r.size.trim()) !== undefined) ||
            (existingVariants ?? []).some(
              (v) => canonicalSize(v.size.trim()) !== undefined,
            );
          const sizeNotSellable =
            hasCanonicalSize &&
            row.size.trim() !== "" &&
            row.size.trim().toLowerCase() !== "one size" &&
            canonicalSize(row.size.trim()) === undefined;
          return (
          <div
            key={row.key}
            style={{
              display: "flex",
              gap: "0.5rem",
              flexWrap: "wrap",
              alignItems: "end",
              opacity: duplicate ? 0.65 : undefined,
            }}
          >
            <div className="aa-field" style={{ flex: "1 1 8rem" }}>
              <label htmlFor={`main-size-${row.key}`}>Size <span className="aa-required" aria-label="required">*</span></label>
              <input
                id={`main-size-${row.key}`}
                list="aa-main-size-options"
                value={row.size}
                maxLength={40}
                onChange={(e) =>
                  updateRow(row.key, { size: e.target.value })
                }
                placeholder="e.g. M…"
                aria-invalid={
                  duplicate || (fieldError && index === 0) ? true : undefined
                }
                aria-describedby={
                  duplicate
                    ? `main-size-duplicate-${row.key}`
                    : fieldError && index === 0
                      ? "main-sizes-error"
                      : undefined
                }
              />
              {duplicate ? (
                <p
                  id={`main-size-duplicate-${row.key}`}
                  className="aa-hint"
                  role="status"
                >
                  {duplicate} This row won&apos;t be added again.
                </p>
              ) : null}
              {sizeNotSellable ? (
                <p className="aa-hint" role="status">
                  {`Size "${row.size.trim()}" is not a shop size (S–10XL) — stock in this size cannot be selected or bought on the storefront.`}
                </p>
              ) : null}
            </div>
            <div className="aa-field" style={{ flex: "0 0 7rem" }}>
              <label htmlFor={`main-stock-${row.key}`}>Stock</label>
              <input
                id={`main-stock-${row.key}`}
                value={row.stock}
                inputMode="numeric"
                disabled={duplicate !== null}
                onChange={(e) =>
                  updateRow(row.key, { stock: e.target.value })
                }
                placeholder="1"
              />
            </div>
            <button
              type="button"
              className="aa-row-action aa-row-action--danger"
              aria-label={`Remove size ${index + 1}`}
              onClick={() =>
                setRows((current) =>
                  current.filter((r) => r.key !== row.key),
                )
              }
            >
              Remove
            </button>
          </div>
          );
        })}
      </div>
      <datalist id="aa-main-size-options">
        {SIZE_OPTIONS.map((size) => (
          <option key={size} value={size} />
        ))}
      </datalist>

      <div className="aa-form-actions">
        <button
          type="button"
          className="aa-secondary"
          onClick={addRow}
          disabled={rows.length >= MAX_VARIANTS_PER_PRODUCT}
        >
          Add size
        </button>
        {rows.length >= MAX_VARIANTS_PER_PRODUCT ? (
          <span className="aa-muted">
            Maximum {MAX_VARIANTS_PER_PRODUCT} variants per product,
            including main sizes.
          </span>
        ) : null}
      </div>
    </div>
  );
}
