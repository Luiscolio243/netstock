# syntax=docker/dockerfile:1.7
# Build context: repository root (the API depends on packages/shared).
# Three stages: compile with dev deps, install prod-only deps, then a small runtime with just the output.

ARG NODE_IMAGE=node:22-alpine

FROM ${NODE_IMAGE} AS base
# Prisma's schema engine (used by `migrate deploy`) links against OpenSSL.
RUN apk add --no-cache openssl
ENV CHECKPOINT_DISABLE=1
WORKDIR /repo
COPY package.json package-lock.json tsconfig.base.json ./
COPY packages/shared/package.json packages/shared/
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/

# ---------- build: TypeScript → dist (needs dev deps) ----------
FROM base AS build
RUN npm ci --workspace @netstock/api --workspace @netstock/shared --include-workspace-root --ignore-scripts
COPY packages/shared packages/shared
COPY apps/api apps/api
# `prisma generate` reads prisma.config.ts, which requires DATABASE_URL even though it never connects.
RUN export DATABASE_URL=postgresql://build:build@localhost:5432/build \
 && npm run build -w @netstock/shared \
 && npm run build -w @netstock/api

# ---------- deps: production dependencies only ----------
FROM base AS deps
# Scripts are skipped and only the two native packages are rebuilt:
# argon2 (prebuilt binary) and @prisma/engines (Linux schema engine for `migrate deploy`).
RUN npm ci --omit=dev --workspace @netstock/api --workspace @netstock/shared --ignore-scripts \
 && npm rebuild argon2 @prisma/engines \
 && npm cache clean --force

# ---------- runtime ----------
FROM ${NODE_IMAGE} AS runtime
RUN apk add --no-cache openssl tini
ENV NODE_ENV=production \
    CHECKPOINT_DISABLE=1 \
    UPLOADS_DIR=/data/uploads
WORKDIR /repo
COPY --from=deps /repo/node_modules ./node_modules
COPY --from=deps /repo/package.json ./
COPY --from=build /repo/packages/shared/package.json packages/shared/
COPY --from=build /repo/packages/shared/dist packages/shared/dist
COPY --from=build /repo/apps/api/package.json /repo/apps/api/prisma.config.ts apps/api/
COPY --from=build /repo/apps/api/prisma/schema.prisma apps/api/prisma/
COPY --from=build /repo/apps/api/prisma/migrations apps/api/prisma/migrations
COPY --from=build /repo/apps/api/dist apps/api/dist
RUN mkdir -p /data/uploads && chown -R node:node /data
USER node
WORKDIR /repo/apps/api
EXPOSE 3000
HEALTHCHECK --interval=15s --timeout=3s --start-period=30s --retries=5 \
  CMD wget -qO- http://127.0.0.1:${API_PORT:-3000}/api/health || exit 1
# Every start: apply pending migrations, run the idempotent seed (demo data only if DEMO_SEED=true), serve.
# tini forwards SIGTERM so Nest's shutdown hooks run on redeploys.
ENTRYPOINT ["/sbin/tini", "--"]
CMD ["sh", "-c", "npx prisma migrate deploy && node dist/prisma/seed.js && exec node dist/src/main.js"]
