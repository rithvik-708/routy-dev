#!/usr/bin/env bash
#
# Nightly backup of the `control` schema (spec 2.17, C4.4), run as the Cloud Run Job
# `routy-backup` (scripts/setup-backup.sh) at 02:00 IST. Never run by CI.
#
# Env: DATABASE_URL (role routy_dashboard, from Secret Manager), BACKUP_BUCKET (gs://…).
# Writes gs://{PROJECT_ID}-routy-backups/control/YYYY-MM-DD.dump.gz (IST date; a re-run the same
# day overwrites it). The dump holds hashes and ciphertext only: no plaintext secret, and the
# credential keys (ROUTY_CREDENTIALS_KEY_V*) are never given to this job.
set -euo pipefail

die() { echo "backup-db: $*" >&2; exit 1; }
: "${DATABASE_URL:?set DATABASE_URL (role routy_dashboard)}"
: "${BACKUP_BUCKET:?set BACKUP_BUCKET (gs://…)}"
[[ "$BACKUP_BUCKET" =~ ^gs://([a-z0-9][a-z0-9._-]{1,220})/?$ ]] || die "BACKUP_BUCKET must look like gs://bucket"
bucket="${BASH_REMATCH[1]}"

day="$(TZ=Asia/Kolkata date +%F)"
object="control/${day}.dump.gz"
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT

# Custom format, control schema only. Ownership is dropped (restore runs as routy_dashboard);
# grants and RLS policies are kept. Never print DATABASE_URL.
pg_dump --dbname="$DATABASE_URL" --schema=control --format=custom --no-owner --file="$tmp/control.dump"
pg_restore --list "$tmp/control.dump" >/dev/null || die "the dump is unreadable"
gzip -9 "$tmp/control.dump"
size="$(stat -c %s "$tmp/control.dump.gz")"

# Upload with the job's service account token from the metadata server (no gcloud in the image).
token="$(curl -sf -H "Metadata-Flavor: Google" \
  "http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/token" \
  | sed -E 's/.*"access_token":"([^"]+)".*/\1/')"
[[ -n "$token" ]] || die "no service account token"
curl -sf -X POST \
  -H "Authorization: Bearer ${token}" \
  -H "Content-Type: application/gzip" \
  --data-binary "@$tmp/control.dump.gz" \
  "https://storage.googleapis.com/upload/storage/v1/b/${bucket}/o?uploadType=media&name=${object//\//%2F}" >/dev/null \
  || die "upload failed"

echo "backup-db: wrote gs://${bucket}/${object} (${size} bytes)"
