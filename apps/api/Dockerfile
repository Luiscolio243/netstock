# syntax=docker/dockerfile:1.7
# Build context: repository root (the API depends on packages/shared).

FROM node:22-alpine AS build
# Prisma's schema engine (used by `migrate deploy`) links against OpenSSL.
RUN apk add --no-cache openssl
ENV CHECKPOINT_DISABLE=1
WORKDIR /repo
COPY package.json package-lock.json tsconfig.base.json ./
COPY packages/shared/package.json packages/shared/
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
# Scripts are skipped here and only the two native packages are rebuilt below:
# argon2 (prebuilt binary) and @prisma/engines (downloads the Linux schema engine once, cached as a layer).
RUN npm ci --workspace @netstock/api --workspace @netstock/shared --include-workspace-root --ignore-scripts \
 && npm rebuild argon2 @prisma/engines
COPY packages/shared packages/shared
COPY apps/api apps/api
# `prisma generate` reads prisma.config.ts, which requires DATABASE_URL even though it never connects.
RUN export DATABASE_URL=postgresql://build:build@localhost:5432/build \
 && npm run build -w @netstock/shared \
 && npm run build -w @netstock/api \
 && npm prune --omit=dev --workspace @netstock/api --workspace @netstock/shared

FROM node:22-alpine AS runtime
RUN apk add --no-cache openssl
ENV NODE_ENV=production \
    CHECKPOINT_DISABLE=1
WORKDIR /repo
# Production deps, including the Prisma CLI needed for `migrate deploy` at start-up.
COPY --from=build /repo/node_modules ./node_modules
COPY --from=build /repo/package.json ./
COPY --from=build /repo/packages/shared/package.json packages/shared/
COPY --from=build /repo/packages/shared/dist packages/shared/dist
COPY --from=build /repo/apps/api apps/api
RUN mkdir -p /data/uploads && chown -R node:node /data
USER node
WORKDIR /repo/apps/api
EXPOSE 3000
HEALTHCHECK --interval=15s --timeout=3s --start-period=30s --retries=5 \
  CMD wget -qO- http://127.0.0.1:3000/api/health || exit 1
CMD ["sh", "-c", "npx prisma migrate deploy && node dist/prisma/seed.js && node dist/src/main.js"]
