# Supabase

This directory holds the local configuration for your Supabase project, along with the migrations, functions, and seed data you add over time. Commit it to version control, but leave out local CLI state such as `.temp/` and any file with secrets, like `functions/.env`.

Run `supabase --help` to see what the CLI can do, or read the [local development guide](https://supabase.com/docs/guides/local-development).

[Supabase](https://supabase.com) is an open source Postgres development platform.

## Routy local stack (contract C16)

Ports: Postgres `127.0.0.1:54322`, API and Auth `54321`, Studio `54323`, Mailpit `54324`. The Data API exposes no schemas (C4.1), and realtime, storage, edge functions and analytics are off.

```sh
pnpm exec supabase start
# C4.1 once per fresh stack; pick any local passwords.
psql postgresql://postgres:postgres@127.0.0.1:54322/postgres -v ON_ERROR_STOP=1 \
  -v dashboard_password=<dashboard-password> -v gateway_password=<gateway-password> \
  -f supabase/bootstrap.sql
DATABASE_URL=postgresql://routy_dashboard:<dashboard-password>@127.0.0.1:54322/postgres pnpm db:migrate
```

`supabase db reset` wipes the database, so run the two steps after it again. Migrations live in `apps/web/drizzle/`, not in `supabase/migrations/`.
