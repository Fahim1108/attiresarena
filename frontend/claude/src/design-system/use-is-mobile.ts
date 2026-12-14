"use client";

import { useSyncExternalStore } from "react";

// Same breakpoint as the rail grid CSS (MerchandisingSection.module.css
// hides grid items 5+ below 768px): a phone viewport is < 768px.
const QUERY = "(max-width: 767px)";

function subscribe(onStoreChange: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  const media = window.matchMedia(QUERY);
  media.addEventListener("change", onStoreChange);
  return () => media.removeEventListener("change", onStoreChange);
}

function getSnapshot(): boolean {
  if (typeof window === "undefined") return false;
  return window.matchMedia(QUERY).matches;
}

function getServerSnapshot(): boolean {
  return false;
}

/**
 * True on a phone viewport (< 768px). Same useSyncExternalStore idiom
 * as usePrefersReducedMotion: the server renders the desktop value,
 * so there is no hydration mismatch, and the value follows rotations
 * and resizes live. Homepage rails use it for their mobile page size
 * (Fahim, 2026-12-14): 4 products per page on a phone, the admin
 * limit on desktop.
 */
export function useIsMobile(): boolean {
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}
