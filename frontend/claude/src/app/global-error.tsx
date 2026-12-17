"use client";

import { useEffect } from "react";

/**
 * Root-layout error boundary (admin-findings C, 2026-12-17). Without
 * this file there is no app error boundary above the root layout or
 * generateMetadata, so any throw there serves the platform's generic
 * "server error" page instead of the app's own retry page — seen live
 * 2026-12-17 as "This page couldn't load — A server error occurred.
 * ERROR 3568018983" on admin + storefront, always cleared on reload.
 * This boundary renders the app's own retry page instead, and logs
 * the failure with a stable tag so the next occurrence is diagnosable
 * from the Worker logs (wrangler tail): watch for
 * [attiresarena:global-error].
 *
 * global-error replaces the root layout when it renders, so it must
 * carry its own <html>/<body> and inline styles (no global CSS).
 */
export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error(
      "[attiresarena:global-error]",
      error?.digest ?? "",
      error?.message ?? String(error),
    );
  }, [error]);
  return (
    <html lang="en">
      <body
        style={{
          margin: 0,
          fontFamily: "system-ui",
          background: "#fff",
          color: "#171717",
        }}
      >
        <main
          style={{
            minHeight: "100vh",
            display: "grid",
            placeContent: "center",
            textAlign: "center",
            padding: 24,
            gap: 12,
          }}
        >
          <h1 style={{ color: "#6B0202", margin: 0 }}>Something went wrong</h1>
          <p style={{ margin: 0 }}>
            We couldn&apos;t load this page. Please try again.
          </p>
          <div>
            <button
              type="button"
              onClick={() => reset()}
              style={{
                background: "#6B0202",
                color: "#fff",
                border: 0,
                borderRadius: 8,
                padding: "10px 18px",
                fontSize: 15,
                cursor: "pointer",
              }}
            >
              Try again
            </button>
          </div>
        </main>
      </body>
    </html>
  );
}
