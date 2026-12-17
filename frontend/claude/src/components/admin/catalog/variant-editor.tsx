"use client";

import { useMemo, useState } from "react";
import { officialShirtSizeGuide } from "@/config/shirt-size-guide";
import { canonicalSize } from "@/lib/catalogue-dimensions";
import { SIZE_OPTIONS } from "@/lib/admin/constants";
import { parseMoneyToMinor } from "@/lib/admin/format";
import {
  MAX_VARIANTS_PER_PRODUCT,
  variantPriceErrors,
  type VariantInput,
} from "@/lib/admin/catalog-variants";

export interface VariantDraftInitial {
  id?: string;
  size: string;
  color: string;
  price_minor: number;
  sale_price_minor: number | null;
  cost_price_minor: number | null;
  stock: number;
  active: boolean;
  onHand: number | null;
  available: number | null;
}

interface VariantDraft {
  key: string;
  id?: string;
  size: string;
  color: string;
  price: string;
  sale: string;
  cost: string;
  stock: string;
  active: boolean;
  onHand: number | null;
  available: number | null;
}

function minorToDecimal(minor: number): string {
  return (minor / 100).toFixed(2);
}

function toDraft(initial: VariantDraftInitial, index: number): VariantDraft {
  return {
    key: initial.id ?? `new-${index}`,
    id: initial.id,
    size: initial.size,
    color: initial.color,
    price: minorToDecimal(initial.price_minor),
    sale:
      initial.sale_price_minor === null
        ? ""
        : minorToDecimal(initial.sale_price_minor),
    cost:
      initial.cost_price_minor === null
        ? ""
        : minorToDecimal(initial.cost_price_minor),
    stock: String(initial.stock),
    active: initial.active,
    onHand: initial.onHand,
    available: initial.available,
  };
}

function toVariantInput(
  draft: VariantDraft,
  canViewCosts: boolean,
): VariantInput {
  const price = parseMoneyToMinor(draft.price) ?? -1;
  const sale =
    draft.sale.trim() === "" ? null : (parseMoneyToMinor(draft.sale) ?? -1);
  // Cost-blind sessions serialize null: the server strips costs on read
  // and rejects cost-blind updates, so a null here can never erase a
  // stored cost.
  const cost =
    !canViewCosts || draft.cost.trim() === ""
      ? null
      : (parseMoneyToMinor(draft.cost) ?? -1);
  const stock = /^\d{1,9}$/.test(draft.stock.trim())
    ? Number.parseInt(draft.stock.trim(), 10)
    : -1;
  return {
    ...(draft.id ? { id: draft.id } : {}),
    size: draft.size.trim(),
    color: draft.color.trim(),
    price_minor: price,
    sale_price_minor: sale,
    cost_price_minor: cost,
    stock,
    active: draft.active,
  };
}

/**
 * Variant editor. Serializes its rows into the hidden `variants_json`
 * field the product Server Action validates. No SKU is shown or entered
 * anywhere: SKUs are server-generated internals.
 *
 * Saved variants cannot be removed from this editor (variants may be
 * referenced by inventory and orders); uncheck Active to hide one. Stock
 * for saved variants is display-only here and changes only through
 * Inventory adjustments. New rows carry an initial stock value.
 */
export function VariantEditor({
  initial,
  canViewCosts,
  fieldError,
}: {
  initial: VariantDraftInitial[];
  /** False for cost-blind roles: cost inputs are omitted entirely. */
  canViewCosts: boolean;
  fieldError?: string;
}) {
  const [rows, setRows] = useState<VariantDraft[]>(() =>
    initial.map(toDraft),
  );
  const [nextKey, setNextKey] = useState(initial.length + 1);

  /** Per-row duplicate note, or null — new rows only. A new row whose
      (size, color) pair already exists as a saved variant, or repeats
      an earlier new row, shows an inline note and is left out of the
      submitted variants, so the duplicate never reaches the server and
      no submit-time error appears. Saved rows are always submitted. */
  const duplicateNotes = useMemo(() => {
    const map = new Map<string, string | null>();
    const savedPairs = rows
      .filter((row) => row.id)
      .map((row) => `${row.size.trim()}\u001f${row.color.trim()}`);
    const seenNew = new Set<string>();
    for (const row of rows) {
      if (row.id) {
        map.set(row.key, null);
        continue;
      }
      const size = row.size.trim();
      const color = row.color.trim();
      let note: string | null = null;
      if (size !== "" && color !== "") {
        const key = `${size}\u001f${color}`;
        if (savedPairs.includes(key)) {
          note = `Size ${size} with color ${color} already exists — edit the saved variant instead.`;
        } else if (seenNew.has(key)) {
          note = `Size ${size} with color ${color} is already listed here.`;
        }
        seenNew.add(key);
      }
      map.set(row.key, note);
    }
    return map;
  }, [rows]);

  const serialized = useMemo(
    () =>
      JSON.stringify(
        rows
          .filter((row) => duplicateNotes.get(row.key) == null)
          .map((row) => toVariantInput(row, canViewCosts)),
      ),
    [rows, canViewCosts, duplicateNotes],
  );

  const updateRow = (key: string, patch: Partial<VariantDraft>) => {
    setRows((current) =>
      current.map((row) => (row.key === key ? { ...row, ...patch } : row)),
    );
  };

  const addRow = () => {
    if (rows.length >= MAX_VARIANTS_PER_PRODUCT) return;
    const key = `new-${nextKey}`;
    setNextKey((n) => n + 1);
    setRows((current) => [
      ...current,
      {
        key,
        size: "",
        color: "",
        price: "",
        sale: "",
        cost: "",
        stock: "1",
        active: true,
        onHand: null,
        available: null,
      },
    ]);
  };

  return (
    <div>
      <p className="aa-muted">
        Size + color, price and stock.
      </p>
      <p className="aa-hint">
        Needs at least one active variant priced above ৳0 with stock
        available.
      </p>
      <details>
        <summary>{officialShirtSizeGuide.title} (inches)</summary>
        <div className="aa-table-scroll">
          <table className="aa-table">
            <thead>
              <tr>
                {officialShirtSizeGuide.columns.map((column) => (
                  <th scope="col" key={column}>{column}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {officialShirtSizeGuide.rows.map((row) => (
                <tr key={row[0]}>
                  {row.map((cell, i) =>
                    i === 0 ? (
                      <th scope="row" key={i}>{cell}</th>
                    ) : (
                      <td key={i} data-label={officialShirtSizeGuide.columns[i] ?? ""}>{cell}</td>
                    ),
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {officialShirtSizeGuide.notes.map((note) => (
          <p key={note} className="aa-muted">
            {note}
          </p>
        ))}
      </details>

      <input type="hidden" name="variants_json" value={serialized} />
      {fieldError ? (
        <p role="alert" className="aa-notice aa-notice--error">
          {fieldError}
        </p>
      ) : null}

      {rows.length === 0 ? (
        <p className="aa-muted">
          No variants yet. Add one below, or leave this empty for a simple
          product.
        </p>
      ) : null}

      <div style={{ display: "grid", gap: "1rem" }}>
        {rows.map((row, index) => {
          const parsed = toVariantInput(row, canViewCosts);
          const hasContent =
            row.size.trim() !== "" ||
            row.color.trim() !== "" ||
            row.price.trim() !== "";
          const hints = hasContent ? variantPriceErrors(parsed) : [];
          // Non-selectable size (admin-findings C, 2026-12-17): the shop
          // only sells canonical apparel sizes (S–10XL). When the
          // product already has a canonical size, a non-canonical one
          // (e.g. XS — live case: Casual shirt) never appears as a
          // button, so its stock can never be selected or bought, while
          // the product list still counts it in Stock. Warn inline so
          // the trap is visible before saving. "One Size" is exempt:
          // it is the documented non-apparel size with its own
          // fallback (raw sizes shown), and a product with no canonical
          // size at all (One Size / XS-only) shows its raw sizes
          // instead, so no warning applies there either.
          const hasCanonicalSize = rows.some(
            (r) => canonicalSize(r.size.trim()) !== undefined,
          );
          const sizeHint =
            hasCanonicalSize &&
            row.size.trim() !== "" &&
            row.size.trim().toLowerCase() !== "one size" &&
            canonicalSize(row.size.trim()) === undefined
              ? `Size "${row.size.trim()}" is not a shop size (S–10XL) — stock in this size cannot be selected or bought on the storefront.`
              : null;
          if (sizeHint) hints.push(sizeHint);
          const saved = Boolean(row.id);
          return (
            <section
              key={row.key}
              aria-label={`Variant ${index + 1}`}
              style={{
                border: "1px solid rgb(var(--admin-border))",
                borderRadius: "var(--admin-radius-card)",
                padding: "1rem",
              }}
            >
              <div className="aa-form-grid aa-form-grid--3">
                <div className="aa-field">
                  <label htmlFor={`variant-size-${row.key}`}>Size <span className="aa-required" aria-label="required">*</span></label>
                  <input
                    id={`variant-size-${row.key}`}
                    list="aa-size-options"
                    value={row.size}
                    maxLength={40}
                    onChange={(e) => updateRow(row.key, { size: e.target.value })}
                    placeholder="e.g. M or custom size"
                    required
                  />
                </div>
                <div className="aa-field">
                  <label htmlFor={`variant-color-${row.key}`}>Color <span className="aa-required" aria-label="required">*</span></label>
                  <input
                    id={`variant-color-${row.key}`}
                    value={row.color}
                    maxLength={80}
                    onChange={(e) => updateRow(row.key, { color: e.target.value })}
                    placeholder="e.g. Maroon"
                    required
                  />
                </div>
                <div className="aa-field">
                  <label htmlFor={`variant-price-${row.key}`}>
                    Regular price (৳) <span className="aa-required" aria-label="required">*</span>
                  </label>
                  <input
                    id={`variant-price-${row.key}`}
                    value={row.price}
                    inputMode="decimal"
                    onChange={(e) => updateRow(row.key, { price: e.target.value })}
                    placeholder="0.00"
                    required
                  />
                </div>
                <div className="aa-field">
                  <label htmlFor={`variant-sale-${row.key}`}>
                    Sale price (৳)
                  </label>
                  <input
                    id={`variant-sale-${row.key}`}
                    value={row.sale}
                    inputMode="decimal"
                    onChange={(e) => updateRow(row.key, { sale: e.target.value })}
                    placeholder="Leave empty for no sale"
                  />
                </div>
                {canViewCosts ? (
                  <div className="aa-field">
                    <label htmlFor={`variant-cost-${row.key}`}>
                      Cost price (৳)
                    </label>
                    <input
                      id={`variant-cost-${row.key}`}
                      value={row.cost}
                      inputMode="decimal"
                      onChange={(e) => updateRow(row.key, { cost: e.target.value })}
                      placeholder="Admin only, never shown to customers"
                    />
                  </div>
                ) : null}
                <div className="aa-field">
                  {saved ? (
                    <span style={{ fontWeight: 600, fontSize: "0.88rem" }}>
                      Stock (see Inventory)
                    </span>
                  ) : (
                    <label htmlFor={`variant-stock-${row.key}`}>
                      Initial stock
                    </label>
                  )}
                  {saved ? (
                    <p className="aa-muted" style={{ margin: 0 }}>
                      On hand {row.onHand ?? "—"} · Available{" "}
                      {row.available ?? "—"}. Change stock in Inventory.
                    </p>
                  ) : (
                    <input
                      id={`variant-stock-${row.key}`}
                      value={row.stock}
                      inputMode="numeric"
                      onChange={(e) => updateRow(row.key, { stock: e.target.value })}
                    />
                  )}
                </div>
              </div>
              <div
                style={{
                  display: "flex",
                  flexWrap: "wrap",
                  gap: "1rem",
                  alignItems: "center",
                  marginTop: "0.75rem",
                }}
              >
                <label
                  style={{
                    display: "inline-flex",
                    gap: "0.45rem",
                    alignItems: "center",
                  }}
                >
                  <input
                    type="checkbox"
                    checked={row.active}
                    onChange={(e) =>
                      updateRow(row.key, { active: e.target.checked })
                    }
                  />
                  Active
                </label>
                {!saved ? (
                  <button
                    type="button"
                    className="aa-row-action aa-row-action--danger"
                    aria-label={`Remove variant ${index + 1}`}
                    onClick={() =>
                      setRows((current) =>
                        current.filter((r) => r.key !== row.key),
                      )
                    }
                  >
                    Remove this variant
                  </button>
                ) : (
                  <span className="aa-muted">
                    Saved variants cannot be removed here; uncheck Active to
                    hide one.
                  </span>
                )}
              </div>
              {hints.map((hint) => (
                <p key={hint} className="aa-notice aa-notice--warning">
                  Variant {index + 1}: {hint}
                </p>
              ))}
              {duplicateNotes.get(row.key) ? (
                <p className="aa-notice aa-notice--warning" role="status">
                  {duplicateNotes.get(row.key)} This row won&apos;t be added
                  again.
                </p>
              ) : null}
            </section>
          );
        })}
      </div>

      <datalist id="aa-size-options">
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
          Add variant
        </button>
        {rows.length >= MAX_VARIANTS_PER_PRODUCT ? (
          <span className="aa-muted">
            Maximum {MAX_VARIANTS_PER_PRODUCT} variants per product.
          </span>
        ) : null}
      </div>
    </div>
  );
}
