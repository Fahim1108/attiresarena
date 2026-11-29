#!/usr/bin/env python3
"""Download ALL Supabase Storage photos/files into one zip (weekly backup).

Usage:
    python3 scripts/download-photos.py --site attiresarena
    python3 scripts/download-photos.py --site trust-incubator \
        --known-buckets site-assets

Environment (never printed or logged):
    SUPABASE_URL              — e.g. https://<ref>.supabase.co
    SUPABASE_SERVICE_ROLE_KEY — service_role key (reads every bucket).

Uses the Supabase Storage REST API (standard library only, no extra
packages). Buckets are discovered from the API at run time; --known-buckets
is only a fallback if that list call fails. Verified buckets in source:
AttiresArena = attires-product-drafts (private product photos),
Trust Incubator = site-assets (public site + product photos). Any other
bucket created later in the dashboard is picked up automatically.

Output (in ./backup-out by default):
    <site>-YYYY-MM-DD.photos.zip   — files stored as <bucket>/<path>
    <site>-YYYY-MM-DD.photos-manifest.csv — bucket,path,size_bytes,status,error
        plus a final TOTAL row with the summed size.

Rules: one failed file never fails the whole backup — it is logged in the
manifest and the run continues. The script exits 1 only for missing/invalid
config (no secrets, bad URL) or if it cannot write the zip at all.
If photos total over 1 GB, the zip is still made and the size is noted.
"""

import argparse
import csv
import json
import os
import sys
import tempfile
import urllib.error
import urllib.parse
import urllib.request
import zipfile
from datetime import datetime, timedelta, timezone

DHAKA = timezone(timedelta(hours=6))

ONE_GB = 1024 * 1024 * 1024
PAGE_SIZE = 100


def fail(message):
    print(f"ERROR: {message}", file=sys.stderr)
    sys.exit(1)


class StorageClient:
    def __init__(self, base_url, service_key):
        self.base = base_url.rstrip("/")
        self.headers = {
            "apikey": service_key,
            "Authorization": f"Bearer {service_key}",
            "Content-Type": "application/json",
        }

    def _request(self, method, path, body=None):
        url = f"{self.base}/storage/v1{path}"
        data = json.dumps(body).encode() if body is not None else None
        req = urllib.request.Request(url, data=data, headers=self.headers, method=method)
        try:
            with urllib.request.urlopen(req, timeout=120) as resp:
                return json.loads(resp.read().decode() or "null")
        except urllib.error.HTTPError as exc:
            detail = exc.read().decode(errors="replace")[:200]
            raise RuntimeError(f"Storage API {method} {path} failed (HTTP {exc.code}): {detail}")

    def _download(self, bucket, obj_path, dest):
        quoted = "/".join(urllib.parse.quote(p, safe="") for p in obj_path.split("/"))
        url = f"{self.base}/storage/v1/object/{urllib.parse.quote(bucket, safe='')}/{quoted}"
        req = urllib.request.Request(url, headers=self.headers, method="GET")
        try:
            with urllib.request.urlopen(req, timeout=300) as resp, open(dest, "wb") as f:
                while True:
                    chunk = resp.read(1024 * 1024)
                    if not chunk:
                        break
                    f.write(chunk)
            return os.path.getsize(dest)
        except urllib.error.HTTPError as exc:
            raise RuntimeError(f"HTTP {exc.code}")

    def list_buckets(self):
        result = self._request("GET", "/bucket")
        return [b["id"] for b in result if b.get("id")]

    def list_objects(self, bucket, prefix=""):
        """All object paths in a bucket, walking subfolders recursively."""
        paths = []
        stack = [prefix]
        while stack:
            current = stack.pop()
            offset = 0
            while True:
                entries = self._request(
                    "POST",
                    f"/object/list/{urllib.parse.quote(bucket, safe='')}",
                    {"prefix": current, "limit": PAGE_SIZE, "offset": offset},
                )
                if not entries:
                    break
                for entry in entries:
                    name = entry.get("name")
                    if not name:
                        continue
                    full = f"{current}{name}" if current else name
                    # Folder entries have no id; recurse into them.
                    if entry.get("id") is None:
                        stack.append(full.rstrip("/") + "/")
                    else:
                        paths.append(full)
                if len(entries) < PAGE_SIZE:
                    break
                offset += PAGE_SIZE
        return sorted(set(paths))


def main():
    parser = argparse.ArgumentParser(description="Download all Supabase Storage files into a zip.")
    parser.add_argument("--site", required=True, help="Site slug, e.g. attiresarena.")
    parser.add_argument("--out-dir", default="./backup-out", help="Output directory.")
    parser.add_argument("--known-buckets", default="",
                        help="Comma-separated fallback bucket names if the API bucket list fails.")
    args = parser.parse_args()

    url = os.environ.get("SUPABASE_URL", "").strip()
    if not url:
        fail("SUPABASE_URL is not set.")
    parsed = urllib.parse.urlparse(url)
    if parsed.scheme not in ("http", "https") or not parsed.netloc:
        fail("SUPABASE_URL has the wrong format. Use https://<project-ref>.supabase.co")
    key = os.environ.get("SUPABASE_SERVICE_ROLE_KEY", "").strip()
    if not key:
        fail("SUPABASE_SERVICE_ROLE_KEY is not set.")

    date_dhaka = datetime.now(DHAKA).strftime("%Y-%m-%d")
    os.makedirs(args.out_dir, exist_ok=True)
    zip_name = f"{args.site}-{date_dhaka}.photos.zip"
    manifest_name = f"{args.site}-{date_dhaka}.photos-manifest.csv"
    zip_path = os.path.join(args.out_dir, zip_name)
    manifest_path = os.path.join(args.out_dir, manifest_name)

    client = StorageClient(url, key)
    try:
        buckets = client.list_buckets()
        print(f"Buckets found: {', '.join(buckets) if buckets else '(none)'}")
    except RuntimeError as exc:
        known = [b.strip() for b in args.known_buckets.split(",") if b.strip()]
        if not known:
            print(f"WARNING: bucket list failed ({exc}); no fallback buckets given.")
            buckets = []
        else:
            print(f"WARNING: bucket list failed ({exc}); using known buckets: {', '.join(known)}")
            buckets = known

    rows = []  # (bucket, path, size_bytes, status, error)
    total_bytes = 0
    failed = 0
    with tempfile.TemporaryDirectory(prefix="photos-backup-") as tmp:
        for bucket in buckets:
            try:
                paths = client.list_objects(bucket)
            except RuntimeError as exc:
                print(f"WARNING: could not list bucket '{bucket}' ({exc}); skipped.")
                continue
            for obj_path in paths:
                dest = os.path.join(tmp, bucket, obj_path)
                os.makedirs(os.path.dirname(dest), exist_ok=True)
                try:
                    size = client._download(bucket, obj_path, dest)
                    rows.append((bucket, obj_path, size, "ok", ""))
                    total_bytes += size
                except Exception as exc:  # one bad file must never stop the run
                    rows.append((bucket, obj_path, 0, "failed", str(exc)[:120]))
                    failed += 1
                    print(f"WARNING: download failed: {bucket}/{obj_path} ({exc})")
                    if os.path.exists(dest):
                        os.remove(dest)
        # Zip what was downloaded, preserving bucket/path.
        with zipfile.ZipFile(zip_path, "w", zipfile.ZIP_DEFLATED, compresslevel=6) as zf:
            for bucket, obj_path, size, status, _err in rows:
                if status != "ok":
                    continue
                src = os.path.join(tmp, bucket, obj_path)
                zf.write(src, arcname=f"{bucket}/{obj_path}")

    rows.append(("TOTAL", "", total_bytes, "ok" if failed == 0 else "partial", ""))
    with open(manifest_path, "w", newline="") as f:
        writer = csv.writer(f)
        writer.writerow(["bucket", "path", "size_bytes", "status", "error"])
        writer.writerows(rows)

    zip_size = os.path.getsize(zip_path)
    ok_count = sum(1 for r in rows if r[3] == "ok" and r[0] != "TOTAL")
    print(f"PHOTOS OK: {ok_count} files, {total_bytes} bytes total, {failed} failed -> {zip_path} ({zip_size} bytes).")
    print(f"PHOTOS OK: manifest {manifest_path}.")
    if total_bytes > ONE_GB:
        print(f"NOTE: photos total {total_bytes} bytes — over 1 GB. Zip still made; check Drive space.")
    if failed:
        print(f"NOTE: {failed} file(s) failed and were skipped; the DB backup is unaffected.")


if __name__ == "__main__":
    try:
        main()
    except SystemExit:
        raise
    except Exception as exc:  # never dump a traceback for a backup job
        print(f"ERROR: photo backup failed: {exc}", file=sys.stderr)
        sys.exit(1)
