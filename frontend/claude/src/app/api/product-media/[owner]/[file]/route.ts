import {
  parseVariantWidth,
  servePublishedMedia,
} from "@/lib/published-media-delivery";

/**
 * Anonymous published-photo delivery. Thin handler only: it awaits
 * the route params, joins them into a storage path, and returns the
 * delivery helper's Response. The single request value read is the
 * allowlisted `w` resize width for product-card variants (anything
 * off-list is ignored and the original is served); headers and
 * cookies are never read or forwarded. Only GET is exported; other
 * write methods get an automatic 405, HEAD is served via GET, and
 * OPTIONS gets an automatic Allow response.
 */
export const dynamic = "force-dynamic";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ owner: string; file: string }> },
): Promise<Response> {
  const { owner, file } = await params;
  const width = parseVariantWidth(new URL(request.url).searchParams.get("w"));
  return servePublishedMedia(`${owner}/${file}`, fetch, { width });
}
