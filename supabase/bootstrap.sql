-- Contract C4.1 bootstrap, for psql: the local Supabase stack (C16) and CI.
--   psql "$ADMIN_URL" -v ON_ERROR_STOP=1 \
--     -v dashboard_password="$DASHBOARD_DB_PASSWORD" -v gateway_password="$GATEWAY_DB_PASSWORD" \
--     -f supabase/bootstrap.sql
-- Production: the Emperor runs C4.1 from docs/CLOUD_CONTRACT.md once in the Supabase SQL editor.
-- Statements below are C4.1 verbatim except the password placeholders.

-- Plain Postgres (CI, tests) has no anon/authenticated roles (C4.1). A no-op on Supabase.
do $$ begin if not exists (select from pg_roles where rolname='anon') then create role anon nologin; end if; if not exists (select from pg_roles where rolname='authenticated') then create role authenticated nologin; end if; end $$;

-- passwords: generate with `openssl rand -hex 24`; store them only in Secret Manager.
create role routy_dashboard login password :'dashboard_password';
create role routy_gateway  login password :'gateway_password';
-- Supabase's `postgres` is not a superuser: it must be a member of a role to create objects owned by it
-- or to set default privileges for it.
grant routy_dashboard, routy_gateway to postgres;
-- drizzle runs `create schema if not exists` for its migrations table, which needs CREATE on the database.
grant create on database postgres to routy_dashboard, routy_gateway;

create schema control   authorization routy_dashboard;
create schema telemetry authorization routy_gateway;
create schema drizzle   authorization routy_gateway;   -- the gateway's drizzle migration table lives here

grant usage on schema control to routy_gateway;
alter default privileges for role routy_dashboard in schema control grant select on tables to routy_gateway;

revoke all on schema control, telemetry, drizzle from public;
revoke all on schema control, telemetry, drizzle from anon, authenticated;

alter role routy_gateway   set search_path = telemetry;
alter role routy_dashboard set search_path = control;
