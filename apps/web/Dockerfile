# syntax=docker/dockerfile:1
#
# routy-web: the landing and the dashboard, one Next.js standalone server on Cloud Run (spec 2.17).
# Build from the repository root (the app needs the workspace's packages/shared):
#
#   docker build -f apps/web/Dockerfile \
#     --build-arg NEXT_PUBLIC_APP_ORIGIN=https://… --build-arg NEXT_PUBLIC_API_ORIGIN=https://… \
#     --build-arg NEXT_PUBLIC_SUPABASE_URL=https://….supabase.co --build-arg NEXT_PUBLIC_SUPABASE_ANON_KEY=… .
#
# NEXT_PUBLIC_* values are inlined at build time, so they are build args. Everything else is runtime
# env (Secret Manager on Cloud Run): see docs/DEPLOY.md. scripts/deploy-cloudrun.sh runs this build.

ARG NODE_VERSION=22

FROM node:${NODE_VERSION}-bookworm-slim AS base
ENV PNPM_HOME=/pnpm PATH=/pnpm:$PATH NEXT_TELEMETRY_DISABLED=1
RUN corepack enable
WORKDIR /repo

# Dependencies: only the manifests, so this layer is reused until a lockfile or manifest changes.
FROM base AS deps
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/web/package.json apps/web/
COPY apps/mock-gateway/package.json apps/mock-gateway/
COPY packages/shared/package.json packages/shared/
COPY packages/cli/package.json packages/cli/
RUN --mount=type=cache,id=pnpm-store,target=/pnpm/store \
    pnpm install --frozen-lockfile --filter "@routy/web..."

FROM deps AS build
COPY packages/shared packages/shared
COPY apps/web apps/web
ARG NEXT_PUBLIC_APP_ORIGIN
ARG NEXT_PUBLIC_API_ORIGIN
ARG NEXT_PUBLIC_SUPABASE_URL
ARG NEXT_PUBLIC_SUPABASE_ANON_KEY
ENV NEXT_PUBLIC_APP_ORIGIN=$NEXT_PUBLIC_APP_ORIGIN \
    NEXT_PUBLIC_API_ORIGIN=$NEXT_PUBLIC_API_ORIGIN \
    NEXT_PUBLIC_SUPABASE_URL=$NEXT_PUBLIC_SUPABASE_URL \
    NEXT_PUBLIC_SUPABASE_ANON_KEY=$NEXT_PUBLIC_SUPABASE_ANON_KEY
# Spec 2.13: a deploy build fails while any legal placeholder in apps/web/content/legal.ts is
# left. Deliberately an ENV, not a build arg, so it can't be switched off from the command line.
ENV ROUTY_REQUIRE_LEGAL=1
RUN for v in NEXT_PUBLIC_APP_ORIGIN NEXT_PUBLIC_API_ORIGIN NEXT_PUBLIC_SUPABASE_URL NEXT_PUBLIC_SUPABASE_ANON_KEY; do \
      eval "test -n \"\${$v}\"" || { echo "missing --build-arg $v" >&2; exit 1; }; \
    done \
 && pnpm --filter @routy/web build

FROM node:${NODE_VERSION}-bookworm-slim AS runner
ENV NODE_ENV=production PORT=8080 HOSTNAME=0.0.0.0 NEXT_TELEMETRY_DISABLED=1
WORKDIR /app
RUN groupadd --system --gid 1001 routy && useradd --system --uid 1001 --gid routy --no-create-home routy
# outputFileTracingRoot is the repo root, so the standalone tree mirrors the workspace layout.
COPY --from=build --chown=routy:routy /repo/apps/web/.next/standalone ./
COPY --from=build --chown=routy:routy /repo/apps/web/.next/static ./apps/web/.next/static
USER routy
EXPOSE 8080
CMD ["node", "apps/web/server.js"]
