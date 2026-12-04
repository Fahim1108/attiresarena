/**
 * Retry helpers for the manual owner backup read.
 *
 * Pure module (no server-only import) so the retry policy is unit-testable.
 * PostgREST already retries a rejected fetch and 503/520 internally; this
 * outer retry covers what it does not: other 5xx, 429/408, and a transport
 * failure (status 0) that survives the inner retries. Permission/schema
 * errors (401/403/404, Postgres 42501/42P01, PGRST* codes) are never
 * retried — repeating them only delays the same failure.
 */
export type BackupPageError = {
  code?: string | null;
  message?: string | null;
};

export type BackupPageResult<T> = {
  data: T[] | null;
  error: BackupPageError | null;
  status?: number;
};

export const BACKUP_MAX_ATTEMPTS = 3;
const BACKUP_RETRY_DELAYS_MS = [250, 750] as const;

export function isRetryableBackupError(
  error: BackupPageError,
  status: number | undefined,
): boolean {
  if (status === 0 || status === 408 || status === 429) return true;
  if (typeof status === "number" && status >= 500) return true;
  // No HTTP status and no PostgREST/Postgres code: the fetch itself failed
  // before any response arrived (postgrest-js reports code "" + status 0).
  if (status === undefined && !error.code) return true;
  return false;
}

/**
 * True only when the table itself is absent (PostgREST schema-cache miss
 * PGRST205, Postgres undefined_table 42P01, or the matching message).
 * Permission (42501), column (PGRST204) and auth errors are NOT missing
 * tables and must still fail the backup loudly.
 */
export function isMissingBackupTableError(error: BackupPageError): boolean {
  if (error.code === "PGRST205" || error.code === "42P01") return true;
  const message = error.message ?? "";
  return (
    /relation .* does not exist/i.test(message) ||
    /could not find the table .* in the schema cache/i.test(message)
  );
}

/** Short label for the owner-facing failure text, e.g. "42501" or "HTTP 502". */
export function backupErrorLabel(
  error: BackupPageError,
  status: number | undefined,
): string {
  if (error.code) return error.code;
  if (status === 0 || status === undefined) return "network";
  return `HTTP ${status}`;
}

export async function readBackupPageWithRetry<T>(
  fetchPage: () => PromiseLike<BackupPageResult<T>>,
  options: {
    maxAttempts?: number;
    sleep?: (ms: number) => Promise<void>;
  } = {},
): Promise<BackupPageResult<T>> {
  const maxAttempts = options.maxAttempts ?? BACKUP_MAX_ATTEMPTS;
  const sleep =
    options.sleep ??
    ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)));
  let result = await fetchPage();
  for (
    let attempt = 1;
    result.error &&
    attempt < maxAttempts &&
    isRetryableBackupError(result.error, result.status);
    attempt += 1
  ) {
    await sleep(BACKUP_RETRY_DELAYS_MS[attempt - 1] ?? 750);
    result = await fetchPage();
  }
  return result;
}
