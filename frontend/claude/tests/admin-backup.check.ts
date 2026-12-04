import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import {
  backupErrorLabel,
  isRetryableBackupError,
  readBackupPageWithRetry,
  type BackupPageResult,
} from "../src/lib/admin/backup-read";

const ok = <T>(data: T[]): BackupPageResult<T> => ({
  data,
  error: null,
  status: 200,
});
const fail = (
  code: string,
  status: number,
): BackupPageResult<never> => ({
  data: null,
  error: { code, message: "boom" },
  status,
});
const noSleep = async () => {};

describe("backup retry classification", () => {
  it("retries transport, timeout, rate-limit and 5xx errors", () => {
    expect(isRetryableBackupError({ code: "" }, 0)).toBe(true);
    expect(isRetryableBackupError({ code: "" }, 408)).toBe(true);
    expect(isRetryableBackupError({ code: "" }, 429)).toBe(true);
    expect(isRetryableBackupError({ code: "" }, 500)).toBe(true);
    expect(isRetryableBackupError({ code: "" }, 502)).toBe(true);
    expect(isRetryableBackupError({ code: "" }, 504)).toBe(true);
    expect(isRetryableBackupError({}, undefined)).toBe(true);
  });

  it("does not retry permission or schema errors", () => {
    expect(isRetryableBackupError({ code: "42501" }, 403)).toBe(false);
    expect(isRetryableBackupError({ code: "42P01" }, 404)).toBe(false);
    expect(isRetryableBackupError({ code: "PGRST204" }, 400)).toBe(false);
    expect(isRetryableBackupError({ code: "PGRST301" }, 401)).toBe(false);
  });
});

describe("readBackupPageWithRetry", () => {
  it("succeeds after transient failures, with short backoff", async () => {
    const delays: number[] = [];
    let calls = 0;
    const result = await readBackupPageWithRetry(
      async () => {
        calls += 1;
        return calls < 3 ? fail("", 0) : ok([{ id: 1 }]);
      },
      { sleep: async (ms) => void delays.push(ms) },
    );
    expect(calls).toBe(3);
    expect(delays).toEqual([250, 750]);
    expect(result.data).toEqual([{ id: 1 }]);
    expect(result.error).toBeNull();
  });

  it("stops after 3 attempts on a persistent transport failure", async () => {
    let calls = 0;
    const result = await readBackupPageWithRetry(
      async () => {
        calls += 1;
        return fail("", 0);
      },
      { sleep: noSleep },
    );
    expect(calls).toBe(3);
    expect(result.error?.code).toBe("");
    expect(result.status).toBe(0);
  });

  it("does not retry a permission error", async () => {
    let calls = 0;
    const result = await readBackupPageWithRetry(
      async () => {
        calls += 1;
        return fail("42501", 403);
      },
      { sleep: noSleep },
    );
    expect(calls).toBe(1);
    expect(result.error?.code).toBe("42501");
  });

  it("returns the first page untouched when it succeeds", async () => {
    let calls = 0;
    const result = await readBackupPageWithRetry(
      async () => {
        calls += 1;
        return ok([1, 2, 3]);
      },
      { sleep: noSleep },
    );
    expect(calls).toBe(1);
    expect(result.data).toEqual([1, 2, 3]);
  });
});

describe("backupErrorLabel", () => {
  it("prefers the database code, then HTTP status, then network", () => {
    expect(backupErrorLabel({ code: "42501" }, 403)).toBe("42501");
    expect(backupErrorLabel({ code: "" }, 502)).toBe("HTTP 502");
    expect(backupErrorLabel({ code: "" }, 0)).toBe("network");
    expect(backupErrorLabel({}, undefined)).toBe("network");
  });
});

describe("backup route guards", () => {
  const route = readFileSync(
    new URL("../src/app/api/admin/backup/route.ts", import.meta.url),
    "utf8",
  );

  it("stays owner-only with the secret-table allowlist intact", () => {
    expect(route).toContain('requireStaff(["owner"])');
    expect(route).not.toContain('"marketing_secrets"');
    expect(route).not.toContain('"checkout_sessions"');
    expect(route).toContain("stripSecrets");
  });

  it("logs table/code/message and surfaces the code to the owner", () => {
    expect(route).toContain('console.error("[backup] read failed"');
    expect(route).toContain("backupErrorLabel(result.error, result.status)");
    expect(route).toContain("readBackupPageWithRetry");
  });
});
