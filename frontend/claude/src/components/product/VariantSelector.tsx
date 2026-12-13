"use client";
import { APPAREL_SIZES, canonicalSize } from "@/lib/catalogue-dimensions";

import { Check } from "lucide-react";
import { useId } from "react";
import { cn } from "@/lib/cn";
import { isLightColor } from "@/lib/color";
import type { ColorOption } from "@/types";

/** Arrow/Home/End navigation for radiogroups: arrowing moves focus and selects, per the radio pattern. */
function onRadioGroupKeyDown(e: React.KeyboardEvent<HTMLDivElement>) {
  if (!["ArrowRight", "ArrowDown", "ArrowLeft", "ArrowUp", "Home", "End"].includes(e.key)) return;
  const options = Array.from(e.currentTarget.querySelectorAll<HTMLButtonElement>('[role="radio"]:not(:disabled)'));
  const current = options.indexOf(e.target as HTMLButtonElement);
  if (current === -1 || !options.length) return;
  e.preventDefault();
  let next: number;
  if (e.key === "Home") next = 0;
  else if (e.key === "End") next = options.length - 1;
  else {
    const delta = e.key === "ArrowRight" || e.key === "ArrowDown" ? 1 : -1;
    next = (current + delta + options.length) % options.length;
  }
  const el = options[next];
  el?.focus();
  el?.click();
}

export function ColorSelector({ colors, value, onChange }: { colors: ColorOption[]; value: string; onChange: (id: string) => void }) {
  const selected = colors.find((c) => c.id === value);
  return (
    <fieldset>
      <legend className="mb-2.5 text-sm text-ink">
        Color: <span className="font-medium">{selected?.name}</span>
      </legend>
      <div className="flex flex-wrap gap-2.5" role="radiogroup" onKeyDown={onRadioGroupKeyDown}>
        {colors.map((c) => {
          const active = c.id === value;
          return (
            <button
              key={c.id}
              type="button"
              role="radio"
              aria-checked={active}
              aria-label={c.name}
              title={c.name}
              tabIndex={active ? 0 : -1}
              onClick={() => onChange(c.id)}
              className={cn("aa-press flex h-11 w-11 items-center justify-center rounded-full border-2 transition-[border-color]", active ? "border-primary" : "border-transparent hover:border-ink/25")}
            >
              <span className={cn("flex h-8 w-8 items-center justify-center rounded-full", isLightColor(c.hex) && "ring-1 ring-inset ring-ink/15")} style={{ backgroundColor: c.hex }}>
                {active && <Check className={cn("h-4 w-4", isLightColor(c.hex) ? "text-ink" : "text-white")} aria-hidden />}
              </span>
            </button>
          );
        })}
      </div>
    </fieldset>
  );
}

/**
 * Sizes the shopper actually sees as buttons: a window of 5 around the
 * anchor size (2026-12-13, Fahim: a product with only an S variant
 * showed a single lonely "S" button — the row must always show ~5
 * sizes, the available ones enabled, neighbours shown disabled so they
 * read as "not available" without being selectable). Every available
 * size is always rendered, wherever it sits; unavailable neighbours
 * fill the 5-window around the anchor (the selected size, else the
 * first available size), clamped to the list edges — S → S, M, L, XL,
 * 2XL; 10XL → 6XL, 7XL, 8XL, 9XL, 10XL. Only canonical apparel size
 * lists get a window; anything else keeps the old available-only
 * behaviour. The currently selected size is always kept visible, so a
 * selection never vanishes when the shopper switches colour to one
 * where that size is sold out. Original order is preserved.
 */
const SIZE_WINDOW = 5;

export function visibleSizes(
  sizes: string[],
  value: string | undefined,
  isAvailable: (s: string) => boolean,
): string[] {
  // Canonical index of each size, or -1 when the list is not a canonical
  // apparel list (non-apparel / free-size products): no window there.
  const canonicalIndexes = sizes.map((s) => {
    const canonical = canonicalSize(s);
    return canonical === undefined ? -1 : APPAREL_SIZES.indexOf(canonical);
  });
  const canonicalList =
    canonicalIndexes.every((i) => i >= 0) &&
    canonicalIndexes.every((v, i, arr) => i === 0 || v > (arr[i - 1] ?? -1));
  if (!canonicalList) {
    return sizes.filter((s) => isAvailable(s) || (value !== undefined && s === value));
  }
  const available = sizes.filter((s) => isAvailable(s));
  if (available.length === 0) {
    // Nothing in stock: keep only a selected size (existing behaviour),
    // otherwise the "Out of stock" state.
    return value !== undefined ? sizes.filter((s) => s === value) : [];
  }
  const anchor = value !== undefined && sizes.includes(value) ? value : available[0]!;
  const anchorIndex = canonicalIndexes[sizes.indexOf(anchor)]!;
  const half = Math.floor(SIZE_WINDOW / 2);
  let start = Math.max(0, anchorIndex - half);
  let end = Math.min(APPAREL_SIZES.length - 1, anchorIndex + half);
  if (end - start + 1 < SIZE_WINDOW) {
    if (start === 0) end = Math.min(APPAREL_SIZES.length - 1, start + SIZE_WINDOW - 1);
    else start = Math.max(0, end - SIZE_WINDOW + 1);
  }
  return sizes.filter(
    (s, i) =>
      isAvailable(s) ||
      s === value ||
      (canonicalIndexes[i]! >= start && canonicalIndexes[i]! <= end),
  );
}

export function SizeSelector({ sizes, labels, locked = false, value, onChange, isAvailable, onSizeGuide, measurements, error }: { sizes: string[]; locked?: boolean; labels?: Record<string, string>; value?: string; onChange: (s: string) => void; isAvailable: (s: string) => boolean; onSizeGuide?: () => void; measurements?: Record<string, string>; error?: string }) {
  const labelId = useId();
  const errorId = useId();
  if (sizes.length === 1 && sizes[0] === "One Size") {
    return <p className="text-sm text-ink">Size: <span className="font-medium">One Size</span></p>;
  }
  const visible = visibleSizes(sizes, value, isAvailable);
  const firstEnabled = visible.findIndex((s) => !locked && isAvailable(s));
  // The selected size with its guide measurements, shown beside the
  // "Size:" line — "Size: M (Chest 40, Length 28–29)". Just the one size;
  // the option buttons below stay plain labels with nothing written in
  // them (Fahim, 2026-11-25).
  const selectedLabel = value
    ? labels?.[value] ?? labels?.[canonicalSize(value) ?? value] ?? canonicalSize(value) ?? value
    : null;
  const selectedMeasurement = value ? measurements?.[value] : undefined;
  const sizeLine =
    visible.length === 0
      ? "Out of stock"
      : selectedLabel
        ? selectedMeasurement
          ? `${selectedLabel} (${selectedMeasurement})`
          : selectedLabel
        : "Select a size";
  return (
    <div>
      <div className="mb-2 flex items-center justify-between sm:mb-2.5">
        <p id={labelId} className="text-sm text-ink">
          Size: <span className="font-medium">{sizeLine}</span>
        </p>
        {onSizeGuide && (
          <button type="button" onClick={onSizeGuide} className="text-xs text-primary underline underline-offset-4 hover:text-primary-dark">
            Size Guide
          </button>
        )}
      </div>
      <div className="flex flex-wrap gap-1.5 sm:gap-2" role="radiogroup" aria-labelledby={labelId} aria-invalid={error ? true : undefined} aria-describedby={error ? errorId : undefined} onKeyDown={onRadioGroupKeyDown}>
        {visible.map((s, i) => {
          const available = isAvailable(s);
          const active = s === value;
          return (
            <button
              key={s}
              type="button"
              role="radio"
              aria-checked={active}
              aria-label={available ? `Size ${s}` : `Size ${s}, ${locked ? "not available for this item" : "sold out"}`}
              disabled={locked || !available}
              tabIndex={active || (!value && i === firstEnabled) ? 0 : -1}
              onClick={() => { if (!locked && available) onChange(s); }}
              className={cn(
                // Compact on phones (Fahim, 2026-12-13): smaller,
                // tighter buttons; desktop keeps the current size.
                "aa-press relative h-9 min-w-11 px-2 rounded-control border text-xs transition-colors sm:h-11 sm:min-w-14 sm:px-3 sm:text-sm",
                active ? "border-primary bg-primary text-white" : "border-line bg-surface text-ink hover:border-ink/50",
                !available && locked && "opacity-40",
                !available && !locked && "cursor-not-allowed text-ink-muted/50 line-through decoration-ink-muted/50 hover:border-line",
              )}
            >
              {labels?.[s] ?? labels?.[canonicalSize(s) ?? s] ?? canonicalSize(s) ?? s}
            </button>
          );
        })}
      </div>
      {error && <p id={errorId} className="mt-2 text-xs text-danger" role="alert">{error}</p>}
    </div>
  );
}
