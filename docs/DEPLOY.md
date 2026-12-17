# Deploying Routy Cloud (landing + dashboard)

This file grows milestone by milestone; DB-8 completes it (Dockerfile, Cloud Run, backups, cron).

## Supabase Auth (DB-1)

- **Providers:** Google and GitHub OAuth (client ids and secrets from issue #6) under Supabase → Authentication → Providers, plus email magic links.
- **URL configuration:** Site URL = `APP_ORIGIN`. Redirect URLs: `{APP_ORIGIN}/auth/callback`, and `http://127.0.0.1:3000/auth/callback` for local development.
- **App env:** `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` and `NEXT_PUBLIC_APP_ORIGIN` are inlined at build time, so pass them to the build. `ROUTY_ADMIN_EMAILS` and `ROUTY_SUPPORT_EMAIL` are read at runtime.
- **Email (limitation):** Supabase's built-in SMTP is for testing only. It sends to a few addresses an hour and only to team members, so magic links will not reach real users with it. Until the domain exists and Resend is set up as custom SMTP (Authentication → Emails → SMTP), sign-in for real users works through Google and GitHub only. Locally, every email lands in Mailpit (`http://127.0.0.1:54324`).
