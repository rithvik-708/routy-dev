# The Cloud Run Job `routy-backup` (spec 2.17, C4.4): pg_dump of the control schema to GCS.
# pg_dump must be at least the server's major version: Supabase runs Postgres 17 (supabase/config.jsonc).
FROM postgres:17-bookworm
RUN apt-get update \
 && apt-get install -y --no-install-recommends curl ca-certificates \
 && rm -rf /var/lib/apt/lists/*
COPY backup-db.sh /usr/local/bin/backup-db.sh
USER postgres
ENTRYPOINT ["/usr/local/bin/backup-db.sh"]
