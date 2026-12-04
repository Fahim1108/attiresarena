"use client";
export default function AdminError({ reset }: { reset: () => void }) {
  return (
    <main id="main" tabIndex={-1} className="aa-auth">
      <h1>Administration unavailable</h1>
      <p>
        Page could not load. Try again.
      </p>
      <button type="button" onClick={reset}>Retry</button>
      <a href="/admin/sign-in">Staff sign-in</a>
    </main>
  );
}
