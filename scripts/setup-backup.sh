#!/usr/bin/env bash
#
# One-time setup of the nightly control-schema backup (spec 2.17, C4.4). The Emperor runs it after
# the first deploy (docs/DEPLOY.md); re-running it is safe and updates the job. It creates:
#   - the private bucket gs://{PROJECT_ID}-routy-backups (asia-south1), objects deleted after 14 days;
#   - the service account routy-backup (may write to that bucket and read the DB URL secret only);
#   - read access on the bucket for routy-web (the /admin backup line);
#   - the Cloud Run Job routy-backup (scripts/backup/Dockerfile running scripts/backup-db.sh);
#   - the Cloud Scheduler job routy-backup-nightly at 02:00 IST, run as routy-scheduler.
# Keep it after Supabase moves to Pro: it costs almost nothing and is a second copy.
set -euo pipefail

die() { echo "setup-backup: $*" >&2; exit 1; }
: "${PROJECT_ID:?set PROJECT_ID}"
REGION="${REGION:-asia-south1}"
AR_REPO="${AR_REPO:-routy}"
BUCKET="gs://${PROJECT_ID}-routy-backups"
DB_SECRET="${DB_SECRET:-routy-web-database-url}"
JOB="routy-backup"
JOB_SA="routy-backup@${PROJECT_ID}.iam.gserviceaccount.com"
SCHEDULER_SA="routy-scheduler@${PROJECT_ID}.iam.gserviceaccount.com"
WEB_SA="${WEB_SA:-routy-web@${PROJECT_ID}.iam.gserviceaccount.com}"
IMAGE="${REGION}-docker.pkg.dev/${PROJECT_ID}/${AR_REPO}/${JOB}:latest"

command -v gcloud >/dev/null || die "gcloud is not installed"
command -v docker >/dev/null || die "docker is not installed"
cd "$(git rev-parse --show-toplevel)"
gcloud secrets describe "$DB_SECRET" --project "$PROJECT_ID" >/dev/null 2>&1 || die "secret $DB_SECRET is missing (docs/DEPLOY.md)"

ensure_sa() {
  local name="$1" display="$2"
  gcloud iam service-accounts describe "${name}@${PROJECT_ID}.iam.gserviceaccount.com" --project "$PROJECT_ID" >/dev/null 2>&1 \
    || gcloud iam service-accounts create "$name" --project "$PROJECT_ID" --display-name "$display"
}

echo "== bucket ${BUCKET}"
if ! gcloud storage buckets describe "$BUCKET" --project "$PROJECT_ID" >/dev/null 2>&1; then
  gcloud storage buckets create "$BUCKET" --project "$PROJECT_ID" --location "$REGION" \
    --uniform-bucket-level-access --public-access-prevention
fi
lifecycle="$(mktemp)"
trap 'rm -f "$lifecycle"' EXIT
echo '{"rule":[{"action":{"type":"Delete"},"condition":{"age":14}}]}' >"$lifecycle"
gcloud storage buckets update "$BUCKET" --project "$PROJECT_ID" --lifecycle-file "$lifecycle"

echo "== service accounts"
ensure_sa routy-backup "Routy control-schema backup job"
ensure_sa routy-scheduler "Routy Cloud Scheduler invoker"
# objectUser (not objectCreator): a same-day re-run overwrites that day's object.
gcloud storage buckets add-iam-policy-binding "$BUCKET" --project "$PROJECT_ID" \
  --member "serviceAccount:${JOB_SA}" --role roles/storage.objectUser >/dev/null
gcloud secrets add-iam-policy-binding "$DB_SECRET" --project "$PROJECT_ID" \
  --member "serviceAccount:${JOB_SA}" --role roles/secretmanager.secretAccessor >/dev/null
# The dashboard's /admin database card lists the bucket to show the last backup (2.5.11).
gcloud storage buckets add-iam-policy-binding "$BUCKET" --project "$PROJECT_ID" \
  --member "serviceAccount:${WEB_SA}" --role roles/storage.objectViewer >/dev/null

echo "== image ${IMAGE}"
docker build --platform linux/amd64 -f scripts/backup/Dockerfile -t "$IMAGE" scripts
docker push "$IMAGE"

echo "== Cloud Run Job ${JOB}"
gcloud run jobs deploy "$JOB" --project "$PROJECT_ID" --region "$REGION" \
  --image "$IMAGE" \
  --service-account "$JOB_SA" \
  --set-secrets "DATABASE_URL=${DB_SECRET}:latest" \
  --set-env-vars "BACKUP_BUCKET=${BUCKET}" \
  --tasks 1 --max-retries 1 --task-timeout 15m --cpu 1 --memory 512Mi
gcloud run jobs add-iam-policy-binding "$JOB" --project "$PROJECT_ID" --region "$REGION" \
  --member "serviceAccount:${SCHEDULER_SA}" --role roles/run.invoker >/dev/null

echo "== Cloud Scheduler routy-backup-nightly (02:00 IST)"
run_uri="https://run.googleapis.com/v2/projects/${PROJECT_ID}/locations/${REGION}/jobs/${JOB}:run"
schedule_flags=(--project "$PROJECT_ID" --location "$REGION" --schedule "0 2 * * *" --time-zone "Asia/Kolkata"
  --uri "$run_uri" --http-method POST --oauth-service-account-email "$SCHEDULER_SA")
if gcloud scheduler jobs describe routy-backup-nightly --project "$PROJECT_ID" --location "$REGION" >/dev/null 2>&1; then
  gcloud scheduler jobs update http routy-backup-nightly "${schedule_flags[@]}"
else
  gcloud scheduler jobs create http routy-backup-nightly "${schedule_flags[@]}"
fi

echo "Done. Test it now: gcloud run jobs execute ${JOB} --project ${PROJECT_ID} --region ${REGION} --wait"
echo "then: gcloud storage ls ${BUCKET}/control/"
