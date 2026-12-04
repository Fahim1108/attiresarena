/**
 * Product-card image variant URL (PageSpeed fix, 2026-12-04).
 *
 * Cards render at ~185px CSS on phones and ~320px on desktop, but the
 * published-media route served the original upload (e.g. 1200px,
 * 297 KiB) into that slot. Appending the allowlisted `w` parameter
 * asks the delivery route for a resized variant instead; the route
 * validates the width against its own allowlist and falls back to
 * the original bytes whenever resizing is unavailable, so this URL
 * is always safe to emit. Only same-origin published-media URLs are
 * rewritten — signed Storage URLs, local artwork, and anything
 * already carrying a query string pass through untouched. The
 * product-page gallery deliberately does NOT use this helper: it
 * keeps the full-size original.
 */
export const PRODUCT_CARD_IMAGE_WIDTH = 640;

const PUBLISHED_MEDIA_URL = /^\/api\/product-media\/[^?#]+$/;

export function productCardImageSrc(src: string): string {
  if (!PUBLISHED_MEDIA_URL.test(src)) return src;
  return `${src}?w=${PRODUCT_CARD_IMAGE_WIDTH}`;
}
