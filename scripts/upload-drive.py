#!/usr/bin/env python3
"""Upload one backup file to Google Drive with a service account.

Usage:
    python3 scripts/upload-drive.py --file backup-out/attiresarena-2026-11-29.sql.gz --site attiresarena
    python3 scripts/upload-drive.py --file backup-out/attiresarena-2026-11-29.manifest.json --site attiresarena --no-prune

Environment (never printed or logged):
    GOOGLE_SERVICE_ACCOUNT_JSON — service-account key, as a JSON string
                                  OR a path to a .json key file.
    GOOGLE_DRIVE_FOLDER_ID      — Drive folder ID (from the folder URL).
                                  Can also be passed with --folder.

The service-account email must be shared on the Drive folder as Editor.
Old backups are pruned by count: for each kind (.sql.gz dump and
.photos.zip photos) the newest 5 weekly backups are kept and older ones
for this site are deleted. Manifest files are never deleted by this script.
"""

import argparse
import json
import os
import re
import sys

try:
    from google.oauth2 import service_account
    from googleapiclient.discovery import build
    from googleapiclient.errors import HttpError
    from googleapiclient.http import MediaFileUpload
except ImportError:
    print(
        "ERROR: google-api-python-client is not installed. "
        "Run: pip install google-api-python-client google-auth",
        file=sys.stderr,
    )
    sys.exit(2)

SCOPES = ["https://www.googleapis.com/auth/drive"]
# Weekly backup files: <site>-YYYY-MM-DD.sql.gz and <site>-YYYY-MM-DD.photos.zip
BACKUP_PATTERN = re.compile(r"^([a-z0-9-]+)-(\d{4}-\d{2}-\d{2})\.(sql\.gz|photos\.zip)$")


def fail(message):
    print(f"ERROR: {message}", file=sys.stderr)
    sys.exit(1)


def load_credentials(raw):
    """Parse the service-account key. Only key names are checked, never logged."""
    if not raw:
        fail("GOOGLE_SERVICE_ACCOUNT_JSON is not set.")
    if os.path.isfile(raw):
        with open(raw) as f:
            info = json.load(f)
    else:
        try:
            info = json.loads(raw)
        except json.JSONDecodeError:
            fail("GOOGLE_SERVICE_ACCOUNT_JSON is not valid JSON and not a file path.")
    for key in ("client_email", "private_key"):
        if key not in info:
            fail("GOOGLE_SERVICE_ACCOUNT_JSON is not a service-account key (missing field).")
    return service_account.Credentials.from_service_account_info(info, scopes=SCOPES)


def prune_old_backups(service, folder_id, site, keep_count):
    """Keep the newest `keep_count` weekly backups per kind (.sql.gz, .photos.zip).

    Deletes older files for this site only. Dates come from the filename
    (YYYY-MM-DD), so a file uploaded late is still judged by its backup date.
    """
    page_token = None
    found = []
    while True:
        result = (
            service.files()
            .list(
                q=f"'{folder_id}' in parents and name contains '{site}-' and trashed = false",
                fields="nextPageToken, files(id, name)",
                pageToken=page_token,
                pageSize=100,
            )
            .execute()
        )
        found.extend(result.get("files", []))
        page_token = result.get("nextPageToken")
        if not page_token:
            break
    by_kind = {}
    for item in found:
        match = BACKUP_PATTERN.match(item["name"])
        if not match or match.group(1) != site:
            continue
        by_kind.setdefault(match.group(3), []).append((match.group(2), item))
    deleted = 0
    for kind, dated in by_kind.items():
        dated.sort(key=lambda pair: pair[0], reverse=True)
        for _date, item in dated[keep_count:]:
            service.files().delete(fileId=item["id"]).execute()
            print(f"DELETED old backup: {item['name']}")
            deleted += 1
    if deleted == 0:
        print(f"PRUNE: keeping newest {keep_count} per kind, nothing to delete.")
    return deleted


def main():
    parser = argparse.ArgumentParser(description="Upload a backup file to Google Drive.")
    parser.add_argument("--file", required=True, help="Local file to upload.")
    parser.add_argument("--site", required=True, help="Site slug, e.g. attiresarena.")
    parser.add_argument("--folder", default=None, help="Drive folder ID (or set GOOGLE_DRIVE_FOLDER_ID).")
    parser.add_argument("--keep-count", type=int, default=5,
                        help="Keep this many newest weekly backups per kind (dump + photos).")
    parser.add_argument("--no-prune", action="store_true", help="Upload only, do not delete old backups.")
    args = parser.parse_args()

    if not os.path.isfile(args.file):
        fail(f"file not found: {args.file}")

    folder_id = args.folder or os.environ.get("GOOGLE_DRIVE_FOLDER_ID")
    if not folder_id:
        fail("GOOGLE_DRIVE_FOLDER_ID is not set.")

    creds = load_credentials(os.environ.get("GOOGLE_SERVICE_ACCOUNT_JSON"))
    try:
        service = build("drive", "v3", credentials=creds)
        media = MediaFileUpload(args.file, resumable=True)
        uploaded = (
            service.files()
            .create(
                body={"name": os.path.basename(args.file), "parents": [folder_id]},
                media_body=media,
                fields="id, name, size",
            )
            .execute()
        )
    except HttpError as exc:
        fail(f"Google Drive upload failed: {exc}")
    print(f"UPLOADED: {uploaded['name']} ({uploaded.get('size', '?')} bytes).")

    if not args.no_prune:
        try:
            prune_old_backups(service, folder_id, args.site, args.keep_count)
        except HttpError as exc:
            fail(f"Google Drive prune failed: {exc}")


if __name__ == "__main__":
    main()
