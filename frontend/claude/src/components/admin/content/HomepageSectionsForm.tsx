"use client";

import { useActionState, useMemo, useState } from "react";
import { FormMessage, SubmitButton } from "@/components/admin/ui-client";
import type { AdminActionResult } from "@/lib/admin/authorization";
import {
  EMPTY_PRONE_BUILTIN_IDS,
  HOMEPAGE_SECTIONS_SCHEMA,
  MAX_CUSTOM_SECTIONS,
  builtinSectionIsEditable,
  builtinSectionLabel,
  type HomepageSectionEntry,
  type HomepageSectionsConfig,
} from "@/lib/homepage-sections";

type FormAction = (
  prev: AdminActionResult | null,
  form: FormData,
) => Promise<AdminActionResult>;

export interface SectionProductOption {
  id: string;
  name: string;
}

export interface SectionCategoryOption {
  slug: string;
  name: string;
}

function entryLabel(entry: HomepageSectionEntry): string {
  return entry.kind === "builtin" ? builtinSectionLabel(entry.id) : entry.title || "Untitled section";
}

function entryKindLabel(entry: HomepageSectionEntry): string {
  if (entry.kind === "builtin") return "Built-in section";
  return entry.kind === "custom-products" ? "Custom product section" : "Custom text / banner section";
}

export function HomepageSectionsForm({
  action,
  initial,
  products,
  categories,
}: {
  action: FormAction;
  initial: HomepageSectionsConfig;
  products: SectionProductOption[];
  categories: SectionCategoryOption[];
}) {
  const [state, formAction] = useActionState(action, null);
  const [sections, setSections] = useState<HomepageSectionEntry[]>(initial.sections);
  const [localError, setLocalError] = useState<string | null>(null);

  const customCount = sections.filter((section) => section.kind !== "builtin").length;
  const payload = useMemo(
    () => JSON.stringify({ version: 1, sections }),
    [sections],
  );

  function update(index: number, patch: Partial<HomepageSectionEntry>) {
    setSections((current) =>
      current.map((section, i) =>
        i === index ? ({ ...section, ...patch } as HomepageSectionEntry) : section,
      ),
    );
  }

  function move(index: number, direction: -1 | 1) {
    setSections((current) => {
      const target = index + direction;
      if (target < 0 || target >= current.length) return current;
      const next = [...current];
      const [moved] = next.splice(index, 1);
      if (!moved) return current;
      next.splice(target, 0, moved);
      return next;
    });
  }

  function remove(index: number) {
    setSections((current) => current.filter((_, i) => i !== index));
  }

  function add(kind: "custom-products" | "custom-text") {
    if (customCount >= MAX_CUSTOM_SECTIONS) {
      setLocalError(`At most ${MAX_CUSTOM_SECTIONS} custom sections are allowed.`);
      return;
    }
    setLocalError(null);
    const id = `custom-${Date.now().toString(36)}`;
    setSections((current) => [
      ...current,
      kind === "custom-products"
        ? {
            kind,
            id,
            enabled: true,
            title: "",
            subtitle: "",
            categorySlug: "",
            productIds: [],
            limit: 8,
          }
        : { kind, id, enabled: true, title: "", text: "", buttonLabel: "", buttonHref: "" },
    ]);
  }

  function validateBeforeSave() {
    const parsed = HOMEPAGE_SECTIONS_SCHEMA.safeParse({ version: 1, sections });
    setLocalError(
      parsed.success
        ? null
        : (parsed.error.issues[0]?.message ?? "Check the sections and try again."),
    );
    return parsed.success;
  }

  return (
    <form
      action={formAction}
      onSubmit={(event) => {
        if (!validateBeforeSave()) event.preventDefault();
      }}
    >
      <FormMessage state={state} />
      {localError ? (
        <p role="alert" className="aa-hint text-admin-danger">
          {localError}
        </p>
      ) : null}
      <input type="hidden" name="homepage_sections" value={payload} />
      <ol className="space-y-3">
        {sections.map((entry, index) => (
          <li
            key={entry.id}
            className="rounded-admin-card border border-admin-border bg-admin-card p-4"
          >
            <div className="flex flex-wrap items-center gap-3">
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-semibold text-admin-text">
                  {index + 1}. {entryLabel(entry)}
                </span>
                <span className="block text-[13px] text-admin-text-secondary">
                  {entryKindLabel(entry)}
                  {entry.kind === "builtin" && EMPTY_PRONE_BUILTIN_IDS.has(entry.id)
                    ? " · shows only when it has content"
                    : ""}
                </span>
              </span>
              <label className="flex min-h-11 items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={entry.enabled}
                  onChange={(event) => update(index, { enabled: event.target.checked })}
                  aria-label={`Enable ${entryLabel(entry)}`}
                />
                {entry.enabled ? "Enabled" : "Disabled"}
              </label>
              <span className="flex gap-1">
                <button
                  type="button"
                  className="aa-row-action min-h-11 min-w-11"
                  onClick={() => move(index, -1)}
                  disabled={index === 0}
                  aria-label={`Move ${entryLabel(entry)} up`}
                >
                  ↑
                </button>
                <button
                  type="button"
                  className="aa-row-action min-h-11 min-w-11"
                  onClick={() => move(index, 1)}
                  disabled={index === sections.length - 1}
                  aria-label={`Move ${entryLabel(entry)} down`}
                >
                  ↓
                </button>
                {entry.kind !== "builtin" ? (
                  <button
                    type="button"
                    className="aa-row-action min-h-11"
                    onClick={() => remove(index)}
                    aria-label={`Delete ${entryLabel(entry)}`}
                  >
                    Delete
                  </button>
                ) : null}
              </span>
            </div>

            {entry.kind === "builtin" && builtinSectionIsEditable(entry.id) ? (
              <BuiltinProductFields
                entry={entry}
                products={products}
                onChange={(patch) => update(index, patch)}
              />
            ) : null}
            {entry.kind === "custom-products" ? (
              <CustomProductFields
                entry={entry}
                products={products}
                categories={categories}
                onChange={(patch) => update(index, patch)}
              />
            ) : null}
            {entry.kind === "custom-text" ? (
              <div className="aa-form-grid mt-3">
                <div className="aa-field">
                  <label htmlFor={`${entry.id}-title`}>Title *</label>
                  <input
                    id={`${entry.id}-title`}
                    value={entry.title}
                    maxLength={80}
                    required
                    onChange={(event) => update(index, { title: event.target.value })}
                  />
                </div>
                <div className="aa-field aa-field--full">
                  <label htmlFor={`${entry.id}-text`}>Text</label>
                  <textarea
                    id={`${entry.id}-text`}
                    value={entry.text}
                    maxLength={600}
                    rows={3}
                    onChange={(event) => update(index, { text: event.target.value })}
                  />
                </div>
                <div className="aa-field">
                  <label htmlFor={`${entry.id}-button-label`}>Button label</label>
                  <input
                    id={`${entry.id}-button-label`}
                    value={entry.buttonLabel}
                    maxLength={40}
                    placeholder="Shop now"
                    onChange={(event) => update(index, { buttonLabel: event.target.value })}
                  />
                </div>
                <div className="aa-field">
                  <label htmlFor={`${entry.id}-button-href`}>Button link</label>
                  <input
                    id={`${entry.id}-button-href`}
                    value={entry.buttonHref}
                    maxLength={500}
                    placeholder="/shop"
                    onChange={(event) => update(index, { buttonHref: event.target.value })}
                  />
                  <p className="aa-hint">Site path like /shop, or a full https:// link.</p>
                </div>
              </div>
            ) : null}
          </li>
        ))}
      </ol>

      <div className="aa-form-actions" >
        <button type="button" className="aa-row-action min-h-11" onClick={() => add("custom-products")}>
          + Add product section
        </button>
        <button type="button" className="aa-row-action min-h-11" onClick={() => add("custom-text")}>
          + Add text / banner section
        </button>
      </div>
      <p className="aa-hint">
        Changes apply to the homepage after Save. A section with no products or content stays
        hidden even when enabled.
      </p>
      <div className="aa-form-actions">
        <SubmitButton>Save homepage sections</SubmitButton>
      </div>
    </form>
  );
}

function BuiltinProductFields({
  entry,
  products,
  onChange,
}: {
  entry: Extract<HomepageSectionEntry, { kind: "builtin" }>;
  products: SectionProductOption[];
  onChange: (patch: Partial<HomepageSectionEntry>) => void;
}) {
  function toggleProduct(id: string, checked: boolean) {
    onChange({
      productIds: checked
        ? [...entry.productIds, id]
        : entry.productIds.filter((productId) => productId !== id),
    });
  }

  return (
    <div className="aa-form-grid mt-3">
      <ProductPicker
        entryId={entry.id}
        products={products}
        productIds={entry.productIds}
        onToggle={toggleProduct}
        hint="Picked products show in pick order (up to 8 on the homepage). Leave all unpicked to use the automatic picks."
      />
      {entry.productIds.length > 0 ? (
        <div className="aa-field aa-field--full">
          <button
            type="button"
            className="aa-row-action min-h-11"
            onClick={() => onChange({ productIds: [] })}
          >
            Clear picks — use automatic picks
          </button>
        </div>
      ) : null}
    </div>
  );
}

/**
 * Searchable product checklist, shared by editable built-in sections and
 * custom product sections. Same rows, same 44px touch targets, same
 * 60-result cap — one pattern to learn on a phone.
 */
function ProductPicker({
  entryId,
  products,
  productIds,
  onToggle,
  hint,
}: {
  entryId: string;
  products: SectionProductOption[];
  productIds: string[];
  onToggle: (id: string, checked: boolean) => void;
  hint: string;
}) {
  const [search, setSearch] = useState("");
  const visible = products
    .filter((product) => product.name.toLowerCase().includes(search.trim().toLowerCase()))
    .slice(0, 60);

  return (
    <div className="aa-field aa-field--full">
      <label htmlFor={`${entryId}-search`}>
        Pick products ({productIds.length} picked)
      </label>
      <input
        id={`${entryId}-search`}
        value={search}
        placeholder="Search products…"
        onChange={(event) => setSearch(event.target.value)}
      />
      <div className="mt-2 max-h-56 space-y-1 overflow-y-auto rounded-admin-card border border-admin-border p-2">
        {visible.length === 0 ? (
          <p className="aa-hint">No products match.</p>
        ) : (
          visible.map((product) => (
            <label key={product.id} className="flex min-h-11 items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={productIds.includes(product.id)}
                onChange={(event) => onToggle(product.id, event.target.checked)}
              />
              {product.name}
            </label>
          ))
        )}
      </div>
      <p className="aa-hint">{hint}</p>
    </div>
  );
}

function CustomProductFields({
  entry,
  products,
  categories,
  onChange,
}: {
  entry: Extract<HomepageSectionEntry, { kind: "custom-products" }>;
  products: SectionProductOption[];
  categories: SectionCategoryOption[];
  onChange: (patch: Partial<HomepageSectionEntry>) => void;
}) {
  function toggleProduct(id: string, checked: boolean) {
    onChange({
      productIds: checked
        ? [...entry.productIds, id]
        : entry.productIds.filter((productId) => productId !== id),
    });
  }

  return (
    <div className="aa-form-grid mt-3">
      <div className="aa-field">
        <label htmlFor={`${entry.id}-title`}>Title *</label>
        <input
          id={`${entry.id}-title`}
          value={entry.title}
          maxLength={80}
          required
          placeholder="e.g. Winter picks"
          onChange={(event) => onChange({ title: event.target.value })}
        />
      </div>
      <div className="aa-field">
        <label htmlFor={`${entry.id}-subtitle`}>Subtitle</label>
        <input
          id={`${entry.id}-subtitle`}
          value={entry.subtitle}
          maxLength={160}
          onChange={(event) => onChange({ subtitle: event.target.value })}
        />
      </div>
      <div className="aa-field">
        <label htmlFor={`${entry.id}-category`}>Category</label>
        <select
          id={`${entry.id}-category`}
          value={entry.categorySlug}
          onChange={(event) => onChange({ categorySlug: event.target.value })}
        >
          <option value="">All products</option>
          {categories.map((category) => (
            <option key={category.slug} value={category.slug}>
              {category.name}
            </option>
          ))}
        </select>
        <p className="aa-hint">Used when no products are picked below.</p>
      </div>
      <div className="aa-field">
        <label htmlFor={`${entry.id}-limit`}>Products per page</label>
        <input
          id={`${entry.id}-limit`}
          type="number"
          min={1}
          max={12}
          value={entry.limit}
          onChange={(event) =>
            onChange({ limit: Math.min(12, Math.max(1, Number(event.target.value) || 8)) })
          }
        />
        <p className="aa-hint">Each page of this section shows this many products; shoppers use the page numbers below the grid to see the rest.</p>
      </div>
      <ProductPicker
        entryId={entry.id}
        products={products}
        productIds={entry.productIds}
        onToggle={toggleProduct}
        hint="Picked products show in pick order. Leave all unpicked to use the category above."
      />
    </div>
  );
}
