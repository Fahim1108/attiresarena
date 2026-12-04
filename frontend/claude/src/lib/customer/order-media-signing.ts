import "server-only";
import { trackingRpcConfiguration } from "@/lib/checkout/config";
import type { CustomerOrderMedia } from "./orders";

/**
 * Signed delivery for order-history photos of unpublished products.
 *
 * customer_order_media returns the /api/product-media/... URL even when
 * the product left the published feed, but that route's published-only
 * policy 404s for unpublished products — the profile showed a broken
 * image (Fahim, 2026-12-04). The RPC already proved the caller owns
 * the order (signed-in) or verified the phone (guest tracking), so
 * the server mints a short-lived signed Storage URL for exactly those
 * resolved paths. Anything that cannot be signed is dropped, so the
 * line falls back to the logo instead of a broken image.
 */

const PRODUCT_MEDIA_BUCKET = "attires-product-drafts";
const SIGNED_URL_TTL_SECONDS = 3600;
const DELIVERY_SRC =
  /^\/api\/product-media\/([0-9a-f-]{36}\/[0-9a-f-]{36}\.(?:jpg|png|webp))$/;

export async function signResolvedOrderMedia(
  resolved: Map<string, CustomerOrderMedia>,
  fetchImpl: typeof fetch = fetch,
): Promise<Map<string, CustomerOrderMedia>> {
  if (resolved.size === 0) return resolved;
  const configuration = trackingRpcConfiguration();
  if (!configuration) return new Map();
  const signed = new Map<string, CustomerOrderMedia>();
  await Promise.all(
    [...resolved].map(async ([productId, media]) => {
      const match = DELIVERY_SRC.exec(media.image.src);
      if (!match?.[1]) return;
      try {
        const response = await fetchImpl(
          `${configuration.url}/storage/v1/object/sign/${PRODUCT_MEDIA_BUCKET}/${match[1]}`,
          {
            method: "POST",
            headers: {
              apikey: configuration.serviceKey,
              Authorization: `Bearer ${configuration.serviceKey}`,
              "Content-Type": "application/json",
            },
            body: JSON.stringify({ expiresIn: SIGNED_URL_TTL_SECONDS }),
            cache: "no-store",
            signal: AbortSignal.timeout(8000),
          },
        );
        if (!response.ok) return;
        const payload: unknown = await response.json();
        const signedPath =
          payload && typeof payload === "object"
            ? (payload as { signedURL?: unknown }).signedURL
            : null;
        if (
          typeof signedPath !== "string" ||
          !signedPath.startsWith("/object/sign/")
        ) {
          return;
        }
        signed.set(productId, {
          slug: media.slug,
          image: {
            src: `${configuration.url}/storage/v1${signedPath}`,
            alt: media.image.alt,
          },
        });
      } catch {
        // Dropped: logo fallback, never a broken image.
      }
    }),
  );
  return signed;
}
