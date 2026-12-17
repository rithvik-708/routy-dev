# Restoring the `control` schema from a backup

The nightly job `routy-backup` (`scripts/backup-db.sh`, set up by `scripts/setup-backup.sh`) writes `gs://{PROJECT_ID}-routy-backups/control/YYYY-MM-DD.dump.gz` (IST date, kept 14 days). It is a `pg_dump --schema=control --format=custom --no-owner` made as `routy_dashboard`. It holds accounts, orgs, projects, environments, API key hashes, provider keys as ciphertext, CLI token hashes, billing rows, the audit log and drizzle's `__control_migrations` table. `telemetry` (the gateway's history) is not in it (C4.4).

**What you also need:** the `ROUTY_CREDENTIALS_KEY_V*` values from Secret Manager. They are never stored in the bucket. Without them the restored provider keys can't be decrypted, and customers would have to add their provider keys again.

This procedure was tested once against Supabase local (C16) on 18/12/2026: a dump taken as below was restored into a fresh database. Row counts, the five `gateway_read` policies, RLS on all 14 tables, the gateway's `select` grant, `org_effective_plan` and every credential's ciphertext matched the source exactly, and `pnpm db:migrate` then ran cleanly.

## Steps

Use a Postgres 17 client (`pg_restore` at least the dump's version). The commands below use the `postgres:17` image so nothing needs installing.

1. **Pick the dump.**
   ```sh
   gcloud storage ls gs://$PROJECT_ID-routy-backups/control/
   gcloud storage cp gs://$PROJECT_ID-routy-backups/control/2027-01-05.dump.gz .
   gunzip 2027-01-05.dump.gz            # → 2027-01-05.dump
   ```
2. **Make the target.** For a fresh Supabase project (ap-south-1), follow `docs/DEPLOY.md` § Supabase: run the C4.1 bootstrap (`docs/CLOUD_CONTRACT.md`) as `postgres` in the SQL editor with **new** passwords, and empty the Data API's exposed schemas. To restore into the existing project instead (not tested), first rename the damaged schema (`alter schema control rename to control_broken;` as `postgres`), then run only C4.1's `control` statements again: `create schema control authorization routy_dashboard;`, `grant usage on schema control to routy_gateway;`, the `alter default privileges … in schema control …` line, and `revoke all on schema control from public, anon, authenticated;`. The other schemas and roles already exist.
3. **Restore everything except the schema itself.** C4.1 already created `control` with its grants:
   ```sh
   pg_restore --list 2027-01-05.dump | grep -v ' SCHEMA - control ' > restore.list
   pg_restore --dbname="$DATABASE_URL" --no-owner --exit-on-error --use-list=restore.list 2027-01-05.dump
   ```
   `DATABASE_URL` is the new project's `routy_dashboard` connection string (session pooler, port 5432, user `routy_dashboard.<project_ref>`). Run the restore as `routy_dashboard`, so the tables belong to it and C4.1's default privileges give the gateway `select`. Without a local client:
   ```sh
   docker run --rm -v "$PWD:/w" -w /w postgres:17 pg_restore --dbname="$DATABASE_URL" --no-owner --exit-on-error --use-list=restore.list 2027-01-05.dump
   ```
4. **Check it.** As `postgres` in the SQL editor:
   ```sql
   select count(*) from control.orgs;                                      -- as expected
   select count(*) from pg_policies where schemaname = 'control';          -- 5
   select count(*) from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'control' and c.relkind = 'r' and not c.relrowsecurity; -- 0
   select has_table_privilege('routy_gateway', 'control.api_keys', 'select'); -- true
   ```
   Then run `pnpm db:migrate` with the new `DATABASE_URL`. It applies only migrations newer than the dump.
5. **Point the services at it.** Add a new version of the `routy-web-database-url` secret (and the gateway's database URL secret, with the new `routy_gateway` password), then redeploy both services. The gateway recreates `telemetry` with its own migrations. Keep the same `ROUTY_CREDENTIALS_KEY_V*` and `ROUTY_INTERNAL_TOKEN`.
6. **Afterwards.** Changes made after the dump's time are lost (at most a day). Tell affected customers if any keys or projects they created that day are missing. Revoked keys are restored as revoked. A key revoked after the dump is live again, so revoke it again from the project's API keys page.
