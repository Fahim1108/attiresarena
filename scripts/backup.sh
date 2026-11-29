#!/usr/bin/env bash
# AttiresArena — weekly database backup (dump only, no upload).
# Run by .github/workflows/weekly-backup.yml every Sunday at 02:00 Dhaka.
# No secrets in this file. Everything comes from environment variables.
#
# Usage:
#   SUPABASE_DB_URL='postgres://...' bash scripts/backup.sh
#   SUPABASE_DB_URL='postgres://...' bash scripts/backup.sh --dry-run
#
# Output (in ./backup-out by default):
#   attiresarena-YYYY-MM-DD.sql.gz        — gzipped pg_dump
#   attiresarena-YYYY-MM-DD.manifest.json — sha256, size, tables + row counts
#   attiresarena-YYYY-MM-DD.storage-objects.csv — Supabase Storage file list
#     (names + sizes only; the image files themselves are in the photos zip
#     made by scripts/download-photos.py — see BACKUP_SETUP.md)
set -euo pipefail

SITE="${SITE_SLUG:-attiresarena}"
OUT_DIR="${BACKUP_OUT_DIR:-./backup-out}"
DRY_RUN=false
if [[ "${1:-}" == "--dry-run" ]]; then
  DRY_RUN=true
fi

# --- 1. Required secret -----------------------------------------------------
if [[ -z "${SUPABASE_DB_URL:-}" ]]; then
  echo "ERROR: SUPABASE_DB_URL is not set." >&2
  exit 1
fi

# Format-only check. The value itself is NEVER printed or logged.
if ! [[ "$SUPABASE_DB_URL" =~ ^postgres(ql)?://.+@.+:[0-9]+/.+ ]]; then
  echo "ERROR: SUPABASE_DB_URL has the wrong format. Use the Supabase pooler string (postgres://user:password@host:6543/postgres)." >&2
  exit 1
fi

mkdir -p "$OUT_DIR"
DATE_DHAKA="$(TZ=Asia/Dhaka date +%F)"
TS_UTC="$(date -u +%Y-%m-%dT%H:%M:%SZ)"
DUMP_NAME="${SITE}-${DATE_DHAKA}.sql.gz"
MANIFEST_NAME="${SITE}-${DATE_DHAKA}.manifest.json"
STORAGE_NAME="${SITE}-${DATE_DHAKA}.storage-objects.csv"

# --- 2. Dry run: validate only, touch no database ---------------------------
if [[ "$DRY_RUN" == true ]]; then
  cat > "${OUT_DIR}/${MANIFEST_NAME}" <<EOF
{
  "site": "${SITE}",
  "date_dhaka": "${DATE_DHAKA}",
  "timestamp_utc": "${TS_UTC}",
  "dry_run": true,
  "file": "${DUMP_NAME}",
  "sha256": "",
  "size_bytes": 0,
  "schemas": ["public"],
  "tables": [],
  "storage_objects_count": 0,
  "note": "Dry run only. No database was touched, no backup was made."
}
EOF
  echo "DRY RUN OK: env names, output path and manifest format are valid."
  echo "DRY RUN OK: would write ${OUT_DIR}/${DUMP_NAME} + ${MANIFEST_NAME}."
  exit 0
fi

# --- 3. Tools ---------------------------------------------------------------
for tool in pg_dump psql gzip python3; do
  if ! command -v "$tool" >/dev/null 2>&1; then
    echo "ERROR: required tool '$tool' is not installed." >&2
    exit 1
  fi
done

# --- 4. Dump ----------------------------------------------------------------
# Dump the app schemas. Most Supabase projects only have "public"; AttiresArena
# also has a "private" schema (order numbers, delivery settings). If the
# private schema does not exist, pg_dump fails — then retry with public only.
# A wrong password / unreachable host is NOT retried: that error is reported.
TMP_SQL="${OUT_DIR}/.dump-${DATE_DHAKA}.sql"
SCHEMAS="public,private"
if ! pg_dump "$SUPABASE_DB_URL" --format=plain --no-owner --no-acl \
    --clean --if-exists -n public -n private -f "$TMP_SQL" 2>"${OUT_DIR}/.pg_dump.err"; then
  if grep -qiE "password authentication failed|connection|could not connect|timeout" "${OUT_DIR}/.pg_dump.err"; then
    echo "ERROR: pg_dump could not connect to the database. Check SUPABASE_DB_URL (host, password, port 6543)." >&2
    exit 1
  fi
  echo "NOTE: no 'private' schema found, retrying dump with 'public' only."
  pg_dump "$SUPABASE_DB_URL" --format=plain --no-owner --no-acl \
    --clean --if-exists -n public -f "$TMP_SQL"
  SCHEMAS="public"
fi

# Table list, from the dump itself (never guessed).
TABLES_FILE="${OUT_DIR}/.tables-${DATE_DHAKA}.txt"
grep -oE "CREATE TABLE (public|private)\.[a-z_0-9]+" "$TMP_SQL" \
  | sed -E "s/CREATE TABLE //" | sort -u > "$TABLES_FILE" || true

# Row counts per table, straight from the live database.
COUNTS_FILE="${OUT_DIR}/.counts-${DATE_DHAKA}.tsv"
: > "$COUNTS_FILE"
while IFS= read -r table; do
  schema="${table%%.*}"
  name="${table##*.}"
  rows="$(psql "$SUPABASE_DB_URL" -t -A -c "SELECT count(*) FROM \"${schema}\".\"${name}\";" 2>/dev/null || echo "-1")"
  printf '%s\t%s\n' "$table" "$rows" >> "$COUNTS_FILE"
done < "$TABLES_FILE"

# Storage file list (names + sizes only, no image downloads).
# If the storage schema cannot be read, keep going — the DB dump is the backup.
STORAGE_COUNT=-1
if psql "$SUPABASE_DB_URL" -c \
    "COPY (SELECT bucket_id, name, (metadata->>'size')::bigint AS size_bytes FROM storage.objects ORDER BY bucket_id, name) TO STDOUT WITH CSV HEADER" \
    > "${OUT_DIR}/${STORAGE_NAME}" 2>/dev/null; then
  STORAGE_COUNT="$(( $(wc -l < "${OUT_DIR}/${STORAGE_NAME}") - 1 ))"
else
  echo "Storage object list unavailable (storage schema not readable). Backup continues without it." > "${OUT_DIR}/${STORAGE_NAME}"
fi

# --- 5. Compress + checksum --------------------------------------------------
gzip -f "$TMP_SQL"
DUMP_PATH="${OUT_DIR}/${DUMP_NAME}"
mv "${TMP_SQL}.gz" "$DUMP_PATH"
SHA256="$(sha256sum "$DUMP_PATH" | awk '{print $1}')"
SIZE_BYTES="$(stat -c%s "$DUMP_PATH")"

# --- 6. Manifest --------------------------------------------------------------
SITE="$SITE" DATE_DHAKA="$DATE_DHAKA" TS_UTC="$TS_UTC" DUMP_NAME="$DUMP_NAME" \
  SHA256="$SHA256" SIZE_BYTES="$SIZE_BYTES" SCHEMAS="$SCHEMAS" \
  STORAGE_COUNT="$STORAGE_COUNT" \
  python3 - "$COUNTS_FILE" "${OUT_DIR}/${MANIFEST_NAME}" <<'PYEOF'
import json, os, sys

tables = []
with open(sys.argv[1]) as f:
    for line in f:
        line = line.rstrip("\n")
        if not line:
            continue
        name, rows = line.split("\t")
        tables.append({"table": name, "rows": int(rows)})

manifest = {
    "site": os.environ["SITE"],
    "date_dhaka": os.environ["DATE_DHAKA"],
    "timestamp_utc": os.environ["TS_UTC"],
    "dry_run": False,
    "file": os.environ["DUMP_NAME"],
    "sha256": os.environ["SHA256"],
    "size_bytes": int(os.environ["SIZE_BYTES"]),
    "schemas": os.environ["SCHEMAS"].split(","),
    "tables": tables,
    "storage_objects_count": int(os.environ["STORAGE_COUNT"]),
    "note": "Restore into a NEW empty Supabase project only. Never restore into live. See RESTORE_TEST.md.",
}
with open(sys.argv[2], "w") as f:
    json.dump(manifest, f, indent=2)
    f.write("\n")
PYEOF

TABLE_COUNT="$(wc -l < "$COUNTS_FILE")"
rm -f "$TABLES_FILE" "$COUNTS_FILE" "${OUT_DIR}/.pg_dump.err"
echo "BACKUP OK: ${DUMP_PATH} (${SIZE_BYTES} bytes, sha256 ${SHA256:0:12}...)."
echo "BACKUP OK: manifest ${OUT_DIR}/${MANIFEST_NAME} (${TABLE_COUNT} tables)."
