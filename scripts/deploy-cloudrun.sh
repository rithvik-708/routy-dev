#!/usr/bin/env bash
#
# Deploy routy-web (landing + dashboard) to Cloud Run (spec 2.17). The Emperor runs this by hand,
# following docs/DEPLOY.md; CI never does. It builds apps/web/Dockerfile locally, pushes the image
# to Artifact Registry and deploys it. Nothing secret is passed on the command line: secrets come
# from Secret Manager (see SECRETS below), build-time values are public NEXT_PUBLIC_* settings.
#
# Usage: PROJECT_ID=… NEXT_PUBLIC_APP_ORIGIN=… … scripts/deploy-cloudrun.sh [--yes]
# Run `pnpm db:migrate` against production first when the deploy adds migrations (never on boot).
set -euo pipefail

die() { echo "deploy-cloudrun: $*" >&2; exit 1; }

: "${PROJECT_ID:?set PROJECT_ID (the Google Cloud project)}"
REGION="${REGION:-asia-south1}"
SERVICE="routy-web"
AR_REPO="${AR_REPO:-routy}"
# C4.1/C4.4: 1 instance on Supabase Free, 2 on Pro.
MAX_INSTANCES="${MAX_INSTANCES:-1}"
SERVICE_ACCOUNT="${SERVICE_ACCOUNT:-routy-web@${PROJECT_ID}.iam.gserviceaccount.com}"
# Credential key versions present in Secret Manager (C6), e.g. "1 2" during a rotation.
CREDENTIAL_KEY_VERSIONS="${CREDENTIAL_KEY_VERSIONS:-1}"
ROUTY_CREDENTIALS_KEY_CURRENT="${ROUTY_CREDENTIALS_KEY_CURRENT:-1}"
DATABASE_STATEMENT_TIMEOUT_MS="${DATABASE_STATEMENT_TIMEOUT_MS:-10000}"

YES=false
[[ "${1:-}" == "--yes" ]] && YES=true

# Public, inlined at build time (Next.js) and also set at runtime for server code.
BUILD_VARS=(NEXT_PUBLIC_APP_ORIGIN NEXT_PUBLIC_API_ORIGIN NEXT_PUBLIC_SUPABASE_URL NEXT_PUBLIC_SUPABASE_ANON_KEY)
# Runtime, not secret.
RUNTIME_VARS=(ROUTY_GATEWAY_INTERNAL_URL ROUTY_USD_INR ROUTY_ADMIN_EMAILS ROUTY_SUPPORT_EMAIL)
# Optional runtime, not secret (billing, DB-9; email domain, DB-11).
OPTIONAL_VARS=(RAZORPAY_KEY_ID RAZORPAY_PLAN_ID_LIST RAZORPAY_PLAN_ID_FOUNDING ROUTY_EMAIL_DOMAIN)
# The /admin database card reads the last backup from here (scripts/setup-backup.sh).
ROUTY_BACKUP_BUCKET="${ROUTY_BACKUP_BUCKET:-gs://${PROJECT_ID}-routy-backups}"

for v in "${BUILD_VARS[@]}" "${RUNTIME_VARS[@]}"; do
  [[ -n "${!v:-}" ]] || die "set $v (see docs/DEPLOY.md)"
done
[[ "$NEXT_PUBLIC_APP_ORIGIN" == https://* && "$NEXT_PUBLIC_API_ORIGIN" == https://* ]] || die "origins must be https://"
[[ "$MAX_INSTANCES" =~ ^[12]$ ]] || die "MAX_INSTANCES must be 1 (Supabase Free) or 2 (Pro)"

# env var name = Secret Manager secret name. Required ones must exist; optional ones are added if they do.
SECRETS=(
  "DATABASE_URL=routy-web-database-url"
  "ROUTY_INTERNAL_TOKEN=routy-internal-token"
  "CRON_SECRET=routy-cron-secret"
)
for n in $CREDENTIAL_KEY_VERSIONS; do
  [[ "$n" =~ ^[0-9]+$ ]] || die "CREDENTIAL_KEY_VERSIONS must be numbers"
  SECRETS+=("ROUTY_CREDENTIALS_KEY_V${n}=routy-credentials-key-v${n}")
done
OPTIONAL_SECRETS=(
  "RAZORPAY_KEY_SECRET=routy-razorpay-key-secret"
  "RAZORPAY_WEBHOOK_SECRET=routy-razorpay-webhook-secret"
  "RESEND_API_KEY=routy-resend-api-key"
)

command -v gcloud >/dev/null || die "gcloud is not installed"
command -v docker >/dev/null || die "docker is not installed"
cd "$(git rev-parse --show-toplevel)"
[[ -z "$(git status --porcelain --untracked-files=no)" ]] || die "commit or stash your changes first: the image is tagged with the commit"

secret_exists() { gcloud secrets describe "$1" --project "$PROJECT_ID" >/dev/null 2>&1; }
secret_flags=()
for pair in "${SECRETS[@]}"; do
  secret_exists "${pair#*=}" || die "secret ${pair#*=} is missing in Secret Manager (docs/DEPLOY.md)"
  secret_flags+=("${pair}:latest")
done
for pair in "${OPTIONAL_SECRETS[@]}"; do
  if secret_exists "${pair#*=}"; then secret_flags+=("${pair}:latest"); fi
done

# '|' separates the env vars (gcloud's ^|^ syntax): ROUTY_ADMIN_EMAILS has commas, emails have '@'.
env_pairs=(
  "NEXT_PUBLIC_APP_ORIGIN=${NEXT_PUBLIC_APP_ORIGIN}"
  "NEXT_PUBLIC_API_ORIGIN=${NEXT_PUBLIC_API_ORIGIN}"
  "NEXT_PUBLIC_SUPABASE_URL=${NEXT_PUBLIC_SUPABASE_URL}"
  "NEXT_PUBLIC_SUPABASE_ANON_KEY=${NEXT_PUBLIC_SUPABASE_ANON_KEY}"
  "ROUTY_CREDENTIALS_KEY_CURRENT=${ROUTY_CREDENTIALS_KEY_CURRENT}"
  "DATABASE_STATEMENT_TIMEOUT_MS=${DATABASE_STATEMENT_TIMEOUT_MS}"
  "ROUTY_BACKUP_BUCKET=${ROUTY_BACKUP_BUCKET}"
)
for v in "${RUNTIME_VARS[@]}"; do env_pairs+=("${v}=${!v}"); done
for v in "${OPTIONAL_VARS[@]}"; do
  if [[ -n "${!v:-}" ]]; then env_pairs+=("${v}=${!v}"); fi
done
for pair in "${env_pairs[@]}"; do
  [[ "$pair" != *"|"* && "$pair" != *"^"* ]] || die "${pair%%=*} must not contain '|' or '^'"
done
env_list="$(IFS='|'; echo "${env_pairs[*]}")"

TAG="$(git rev-parse --short=12 HEAD)"
IMAGE="${REGION}-docker.pkg.dev/${PROJECT_ID}/${AR_REPO}/${SERVICE}:${TAG}"

cat <<SUMMARY
Deploying ${SERVICE} to ${PROJECT_ID} / ${REGION}
  image          ${IMAGE}
  instances      min 1, max ${MAX_INSTANCES}; 1 vCPU, 512 MiB, concurrency 80
  app origin     ${NEXT_PUBLIC_APP_ORIGIN}
  secrets        ${secret_flags[*]%%=*}
Did you run \`pnpm db:migrate\` against production if this deploy adds migrations?
SUMMARY
if [[ "$YES" != true ]]; then
  read -r -p "Type 'deploy' to continue: " answer
  [[ "$answer" == "deploy" ]] || die "cancelled"
fi

build_args=()
for v in "${BUILD_VARS[@]}"; do build_args+=(--build-arg "${v}=${!v}"); done
# The build fails while apps/web/content/legal.ts still has a placeholder (spec 2.13).
docker build --platform linux/amd64 -f apps/web/Dockerfile "${build_args[@]}" -t "$IMAGE" .
docker push "$IMAGE"

gcloud run deploy "$SERVICE" \
  --project "$PROJECT_ID" \
  --region "$REGION" \
  --image "$IMAGE" \
  --service-account "$SERVICE_ACCOUNT" \
  --port 8080 \
  --cpu 1 \
  --memory 512Mi \
  --concurrency 80 \
  --min-instances 1 \
  --max-instances "$MAX_INSTANCES" \
  --cpu-throttling \
  --allow-unauthenticated \
  --set-env-vars "^|^${env_list}" \
  --set-secrets "$(IFS=,; echo "${secret_flags[*]}")"

echo "Deployed ${IMAGE}. Check ${NEXT_PUBLIC_APP_ORIGIN}/api/health and ${NEXT_PUBLIC_APP_ORIGIN}/."
