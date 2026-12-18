# Deploying Routy Cloud (landing + dashboard)

One Cloud Run service, `routy-web`, serves the landing, `/pricing`, the legal pages and the dashboard on one origin (`APP_ORIGIN`). The database is Supabase (Postgres + Auth) in Mumbai. The gateway is deployed from `rithvik-708/Routy.io`; only the shared parts are repeated here.

You (the Emperor) run everything in this file by hand. Nothing here runs in CI. Steps marked **once** are first-deploy only.

Contents: [Before the first deploy](#before-the-first-deploy) · [Supabase](#supabase-once) · [Google Cloud](#google-cloud-once) · [Secrets and env vars](#secrets-and-env-vars) · [Deploy](#deploy-every-release) · [Scheduler jobs and uptime checks](#scheduler-jobs-and-uptime-checks-once) · [Backups](#backups-once) · [Moving the live landing](#moving-the-live-landing) · [Razorpay](#razorpay) · [Publishing the CLI](#publishing-the-cli) · [Cost](#cost)

## Before the first deploy

- **Legal details.** Fill the five values in `apps/web/content/legal.ts` (Decision issue #2) and confirm the refund wording (#3). The Docker build sets `ROUTY_REQUIRE_LEGAL=1` and fails while any `{{PLACEHOLDER}}` is left. That is on purpose: don't remove it.
- **OAuth apps** for Google and GitHub (issue #6).
- **Tools:** `gcloud` (logged in, `gcloud auth configure-docker asia-south1-docker.pkg.dev`), Docker, pnpm, and Node 22.

## Supabase (once)

1. Create the project `routy-prod` in **ap-south-1 (Mumbai)** on the **Free** plan (C4.4). Move it to **Pro** in place on the first of these: the first Razorpay payment, the database above 350 MB, any pause, egress above 4 GB in a month, or a customer needing more than the Free-stage instance caps. Then redeploy with `MAX_INSTANCES=2`.
2. **Bootstrap (C4.1).** In the SQL editor, as `postgres`, run the C4.1 block from `docs/CLOUD_CONTRACT.md`. Generate the two passwords with `openssl rand -hex 24` and put them only into Secret Manager (below).
   Then set the dashboard's statement timeout on its role. Supabase's session pooler doesn't pass the app's per-connection setting through, and the app refuses to start on the 2-minute default (C4.1's fallback): `alter role routy_dashboard set statement_timeout = '10000ms';` (the value must match `DATABASE_STATEMENT_TIMEOUT_MS`).
3. **Data API:** Project Settings → Data API → remove every schema from "Exposed schemas". The app never uses the Data API.
4. **Connection strings:** use the **session pooler** (Supavisor, IPv4, port 5432), user `routy_dashboard.<project_ref>`. Check `show max_connections` against C4.1's connection budget (Free: about 38 during a deploy overlap; Pro: about 58).
5. **Migrations:** run `pnpm db:migrate` against production **before** each deploy that adds files under `apps/web/drizzle/`, never on boot:
   ```sh
   DATABASE_URL='postgresql://routy_dashboard.<ref>:<password>@<pooler-host>:5432/postgres' pnpm db:migrate
   ```
   It refuses to run as any role other than `routy_dashboard`. Afterwards, `pnpm --filter @routy/web db:check` confirms RLS and the five gateway policies.

### Supabase Auth

- **Providers:** Google and GitHub OAuth (client ids and secrets from issue #6) under Supabase → Authentication → Providers, plus email magic links.
- **URL configuration:** Site URL = `APP_ORIGIN`. Redirect URLs: `{APP_ORIGIN}/auth/callback`, and `http://127.0.0.1:3000/auth/callback` for local development.
- **Email (limitation):** Supabase's built-in SMTP is for testing only. It sends a few emails an hour and only to the project's team members, so magic links won't reach real users. Once the domain exists, set up Resend as custom SMTP (Authentication → Emails → SMTP; allowed on Free). Until then, sign-in for real users works through Google and GitHub only. Locally, every email lands in Mailpit (`http://127.0.0.1:54324`).

## Google Cloud (once)

```sh
export PROJECT_ID=<your-project> REGION=asia-south1
gcloud services enable run.googleapis.com artifactregistry.googleapis.com secretmanager.googleapis.com \
  cloudscheduler.googleapis.com monitoring.googleapis.com --project $PROJECT_ID
gcloud artifacts repositories create routy --repository-format docker --location $REGION --project $PROJECT_ID
# The service's own identity: reads its secrets, nothing else.
gcloud iam service-accounts create routy-web --display-name "routy-web (Cloud Run)" --project $PROJECT_ID
```

## Secrets and env vars

**Secrets** go in Secret Manager. Never put them in a file, a flag or a chat. Grant `routy-web@$PROJECT_ID.iam.gserviceaccount.com` the `roles/secretmanager.secretAccessor` role on each one. To create a secret without the value touching your shell history:

```sh
printf '%s' "$(openssl rand -hex 32)" | gcloud secrets create routy-cron-secret --data-file=- --project $PROJECT_ID
gcloud secrets add-iam-policy-binding routy-cron-secret --project $PROJECT_ID \
  --member serviceAccount:routy-web@$PROJECT_ID.iam.gserviceaccount.com --role roles/secretmanager.secretAccessor
```

| Env var | Secret name | Notes |
|---|---|---|
| `DATABASE_URL` | `routy-web-database-url` | `routy_dashboard`, session pooler (C15) |
| `ROUTY_INTERNAL_TOKEN` | `routy-internal-token` | the same value as the gateway's; `openssl rand -hex 32` |
| `ROUTY_CREDENTIALS_KEY_V1` (…`_Vn`) | `routy-credentials-key-v1` (…) | the same values as the gateway's; `openssl rand -base64 32`. Keep every version in use (C6) |
| `CRON_SECRET` | `routy-cron-secret` | `x-cron-secret` for `/api/cron/daily` |
| `RAZORPAY_KEY_SECRET` | `routy-razorpay-key-secret` | optional until billing (DB-9) |
| `RAZORPAY_WEBHOOK_SECRET` | `routy-razorpay-webhook-secret` | optional until billing (DB-9) |
| `RESEND_API_KEY` | `routy-resend-api-key` | optional; the five transactional emails (2.16) are skipped, with a log line, without it or `ROUTY_EMAIL_DOMAIN` |

`SUPABASE_SERVICE_ROLE_KEY` is **not used**. Don't create it.

**Build args** are public and inlined by Next.js at build time. `scripts/deploy-cloudrun.sh` passes them to `docker build` and also sets them at runtime:

| Var | Value |
|---|---|
| `NEXT_PUBLIC_APP_ORIGIN` | `APP_ORIGIN`, e.g. `https://app.<domain>` (https) |
| `NEXT_PUBLIC_API_ORIGIN` | the gateway's public origin (https), shown in key snippets |
| `NEXT_PUBLIC_SUPABASE_URL` | `https://<ref>.supabase.co` |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | the project's anon (publishable) key |

**Runtime, not secret** (set by the script from your shell):

| Var | Value |
|---|---|
| `ROUTY_GATEWAY_INTERNAL_URL` | where the gateway's `/internal/v1` is reachable |
| `ROUTY_USD_INR` | e.g. `88.0` (display only) |
| `ROUTY_CREDENTIALS_KEY_CURRENT` | the version new provider keys use (default `1`) |
| `ROUTY_ADMIN_EMAILS` | comma-separated, may open `/admin` |
| `ROUTY_SUPPORT_EMAIL` | shown on `/account`; use the same address as `{{SUPPORT_EMAIL}}` |
| `DATABASE_STATEMENT_TIMEOUT_MS` | `10000`; must match the role's `statement_timeout` (checked at startup) |
| `ROUTY_BACKUP_BUCKET` | `gs://$PROJECT_ID-routy-backups` (the script's default); `/admin` shows the last backup from it |
| `RAZORPAY_KEY_ID`, `RAZORPAY_PLAN_ID_LIST`, `RAZORPAY_PLAN_ID_FOUNDING` | optional until billing (DB-9) |
| `ROUTY_EMAIL_DOMAIN` | optional; e.g. `routy.dev`. Emails go from `Routy <hello@{domain}>`; verify the domain in Resend first (Resend answers 403 for an unverified one) |

`ROUTY_ALLOW_PRIVATE_UPSTREAMS` is for development only. The app refuses to start with it in production.

## Deploy (every release)

From a clean checkout of `main`:

```sh
export PROJECT_ID=<project> MAX_INSTANCES=1    # 1 on Supabase Free, 2 on Pro
export NEXT_PUBLIC_APP_ORIGIN=https://… NEXT_PUBLIC_API_ORIGIN=https://… \
       NEXT_PUBLIC_SUPABASE_URL=https://<ref>.supabase.co NEXT_PUBLIC_SUPABASE_ANON_KEY=… \
       ROUTY_GATEWAY_INTERNAL_URL=https://… ROUTY_USD_INR=88.0 \
       ROUTY_ADMIN_EMAILS=you@… ROUTY_SUPPORT_EMAIL=…
scripts/deploy-cloudrun.sh
```

The script:
- builds `apps/web/Dockerfile` (Next.js standalone, non-root user, `PORT=8080`) for linux/amd64;
- pushes the image to `asia-south1-docker.pkg.dev/$PROJECT_ID/routy/routy-web:<commit>`;
- deploys `routy-web` in `asia-south1`: min 1 instance (the landing never waits on a cold start), max `MAX_INSTANCES`, 1 vCPU, 512 MiB, concurrency 80, request-based billing, public, run as `routy-web@…`, secrets from Secret Manager.

It asks you to type `deploy` first (`--yes` skips the prompt).

Rollback: `gcloud run services update-traffic routy-web --to-revisions <previous-revision>=100 --region asia-south1`.

## Scheduler jobs and uptime checks (once)

**Daily cron (2.11)** `POST {APP_ORIGIN}/api/cron/daily` at 03:30 UTC (09:00 IST). It deletes device codes expired over a day ago, marks expired CLI tokens, erases credentials of projects deleted over 30 days ago (C14), lapses the founding price of an org whose payment stayed failed past its grace (2.10.4) and, when email is set up, sends the "trial ends in 4 days" and "trial ended" emails (2.16).

```sh
gcloud scheduler jobs create http routy-daily --project $PROJECT_ID --location $REGION \
  --schedule "30 3 * * *" --time-zone "Etc/UTC" --http-method POST \
  --uri "$NEXT_PUBLIC_APP_ORIGIN/api/cron/daily" \
  --headers "x-cron-secret=$(gcloud secrets versions access latest --secret routy-cron-secret --project $PROJECT_ID)"
```

Cloud Scheduler stores the header in the job's configuration, which anyone with viewer access to Cloud Scheduler in the project can read. After rotating `routy-cron-secret`, update the job (`gcloud scheduler jobs update http routy-daily … --update-headers …`) and redeploy.

**Uptime checks:** in Cloud Monitoring → Uptime checks, create two HTTPS checks on the `APP_ORIGIN` host, one for path `/api/health` (expects 200 and `"status":"ok"`) and one for `/` (expects 200). Use a 1-minute interval and send alerts to your email. The gateway's own checks are in its repo.

## Backups (once)

On Supabase Free there are no platform backups (C4.4). After the first deploy, run:

```sh
PROJECT_ID=<project> scripts/setup-backup.sh
```

It creates:
- the private bucket `gs://$PROJECT_ID-routy-backups` (asia-south1, objects deleted after 14 days);
- the service account `routy-backup`, which can only write to that bucket and read `routy-web-database-url`;
- read access on the bucket for `routy-web`, so `/admin` can show the last backup's date and size;
- the Cloud Run Job `routy-backup`: `scripts/backup-db.sh` runs `pg_dump --schema=control --format=custom` as `routy_dashboard`, gzips it and uploads `control/YYYY-MM-DD.dump.gz`;
- the Cloud Scheduler job `routy-backup-nightly` at 02:00 IST.

The job never receives a credential key, and the dump holds only hashes and ciphertext. Test it once with `gcloud run jobs execute routy-backup --region $REGION --wait`. Keep the job after the move to Pro, as a second copy.

Restoring: `docs/RESTORE.md`.

## Moving the live landing

> **TODO (#16):** fill in where the landing is deployed today and who controls the DNS. The repo's GitHub homepage is https://routy-dev.vercel.app, and PRs get Vercel preview checks, which points to Vercel, but please confirm in #16.

Fixed until then (spec 2.17):
- Today's host and the domain's DNS stay untouched until `routy-web` passes the joint acceptance test (C17, #22) and the landing visual test.
- Then you point the domain at `routy-web` (Cloud Run domain mapping, or a load balancer in front of it). The exact steps get written here once #16 is answered.
- **Rollback:** point DNS back at today's host.

## Razorpay

Billing is built (DB-9, #20); the account setup is #19. Until all five `RAZORPAY_*` variables are set, `/billing` says "Billing isn't available yet" and the webhook rejects every call. Nothing else changes.

**1. Plans** (Razorpay dashboard → Subscriptions → Plans), in test mode first:
- "Routy Pro": monthly, interval 1, ₹14,999 (1499900 paise);
- "Routy Pro (founding)": monthly, interval 1, ₹9,999 (999900 paise).

Copy the two plan ids (`plan_…`) into `RAZORPAY_PLAN_ID_LIST` and `RAZORPAY_PLAN_ID_FOUNDING`.

**2. Webhook** (Account & Settings → Webhooks): URL `{APP_ORIGIN}/api/webhooks/razorpay`, a long random secret (`openssl rand -hex 32`) and these events:
`subscription.authenticated, subscription.activated, subscription.charged, subscription.pending, subscription.halted, subscription.cancelled, subscription.completed, subscription.resumed, subscription.paused, payment.failed`.
The secret goes in `routy-razorpay-webhook-secret`. Razorpay retries a failed delivery for 24 hours and then **disables the webhook**, so watch for 5xx on that path in Cloud Run's logs. Every delivery is stored in `control.billing_events` (with `error` when it couldn't be applied).

**3. Keys** (Account & Settings → API keys): the key id goes in `RAZORPAY_KEY_ID` (plain env) and the secret in `routy-razorpay-key-secret`. Subscriptions need **Flash Checkout** enabled in the dashboard, per Razorpay's docs.

**4. Secrets and redeploy:**

```sh
read -rs -p "Razorpay key secret: " V && printf '%s' "$V" | gcloud secrets create routy-razorpay-key-secret --data-file=- --project $PROJECT_ID
read -rs -p "Webhook secret: " V && printf '%s' "$V" | gcloud secrets create routy-razorpay-webhook-secret --data-file=- --project $PROJECT_ID
unset V
for s in routy-razorpay-key-secret routy-razorpay-webhook-secret; do
  gcloud secrets add-iam-policy-binding $s --project $PROJECT_ID \
    --member serviceAccount:routy-web@$PROJECT_ID.iam.gserviceaccount.com --role roles/secretmanager.secretAccessor
done
RAZORPAY_KEY_ID=rzp_test_… RAZORPAY_PLAN_ID_LIST=plan_… RAZORPAY_PLAN_ID_FOUNDING=plan_… ./scripts/deploy-cloudrun.sh
```

**5. Test-mode checklist. Every box must be ticked before any live key is created or deployed.** Run it locally with test keys (`.env.local`), as a test org owner on its trial:

- [ ] **Flash Checkout is on** in the Razorpay dashboard. Subscriptions need it, per Razorpay's docs.
- [ ] **No upfront charge during the trial (most important).** On `/billing`, subscribe while the trial has days left: the subscription is created with `start_at` = trial end. In the Razorpay dashboard, look at the payment Checkout takes. It must be only the small card-authorisation amount, refunded, and **never ₹14,999**. If Razorpay charges the full amount upfront, **stop**: it breaks "no card, no charge during the trial", and billing must change before going live.
- [ ] **Content-Security-Policy for Checkout.** Don't guess Razorpay's addresses. Build and start with the policy in report-only mode (every page reports instead of blocking; only framing stays blocked):
  ```sh
  ROUTY_CSP_REPORT_ONLY=1 pnpm --filter @routy/web build
  ROUTY_CSP_REPORT_ONLY=1 pnpm --filter @routy/web start
  ```
  Open `/billing`, go through Checkout with a test card, and collect every `csp-report: {directive} blocked {address}` line from the server log (the browser console shows the same). Add **exactly** those origins to the matching directives in `apps/web/src/lib/security-headers.ts`, rebuild **without** the flag, and run Checkout again: no CSP error in the console. Never deploy with `ROUTY_CSP_REPORT_ONLY=1`: `/api/csp-report` answers 404 without it.
- [ ] **Subscribe → charge → cancel.**
  - `control.billing_subscriptions.status` goes `created` → `authenticated` → `active` (webhooks `subscription.activated` / `subscription.charged`); `/admin` shows the org on `pro`; the owner gets the "subscription is active" email (if email is set up).
  - Cancel on `/billing` → banner "Pro ends on {date}." → at the cycle end (or by cancelling now in the Razorpay dashboard), `subscription.cancelled` moves the org to `free` with grace until the paid-until date.
  - `control.billing_events` has every event with `processed_at` set and no `error`.
- [ ] **Cancelling after payments stop.** Get a test subscription to `halted` (a test card that fails renewals, or Razorpay's test tools), then click "Cancel subscription" on `/billing`. Razorpay must accept the cancel, and `subscription.cancelled` must arrive. If Razorpay refuses, **stop**: the cancel flow needs a fallback before going live.
- [ ] **Founding switch.** On an org paying the list price, redeem a founding invite, then use "Switch to the founding price". The list subscription shows "cancel at cycle end" in Razorpay, the founding one is `authenticated` with `start_at` = that date, and `billing_subscriptions` holds the founding one after Checkout.

Locally, Razorpay can't reach `127.0.0.1`: use a tunnel you trust for the webhook URL, or resend events from the dashboard once the app is deployed.

**6. Live mode:** only after every box above is ticked. Create the same two plans and the same webhook in live mode, then replace the three ids and both secrets with live values (`gcloud secrets versions add …`) and redeploy.

**Founding invites:** create a code on `/admin` and send the founder `{APP_ORIGIN}/invite/{code}`. The owner of their org accepts it with one click; the cap of 5 counts every org marked founding. An org already paying the list price switches on `/billing`: the list subscription ends at its cycle end and the founding one starts that day, so Pro never stops.

The founding price ends only with the founding subscription itself: when it is cancelled, or when its payments stopped (`halted`) and the 7-day grace ended or was cleared on `/admin` (the daily cron, or the clear itself). Re-subscribing within the grace keeps it.

## Publishing the CLI

Only you publish (issue #14). The first time, run `npm login`, then:

```sh
ROUTY_APP_ORIGIN=https://<APP_ORIGIN> ROUTY_API_ORIGIN=https://<API_ORIGIN> pnpm --filter routy-cli build
cd packages/cli && npm publish --access public
```

`prepublishOnly` refuses to publish a build without https, non-local origins. Check it with `npx -y routy-cli@latest --version`.

## Cost

One always-on `routy-web` instance (1 vCPU, 512 MiB, min 1) in asia-south1 (Tier 1), with request-based billing. Rates are from the Cloud Run pricing page, read on 18/12/2026:
- **Idle:** about **US$9.86 a month** (idle min-instance rate $0.0000025 per vCPU-second and per GiB-second: 2,628,000 s × (1 + 0.5) × $0.0000025).
- **Free tier:** the monthly free tier (180,000 vCPU-seconds, 360,000 GiB-seconds, 2 million requests) brings that down to roughly **$4.6–8.5**, depending on how Google applies it to idle time.
- **Active time:** billed on top, at $0.000024 per vCPU-second while serving requests.

Check the current figure in the Google Cloud pricing calculator before relying on it. The backup job and the scheduler jobs cost cents a month.
