# Ticker Tribes indexer. Build from the repo root:
#   docker build -f apps/indexer/Dockerfile -t tribes-indexer .
# Needs at run time: DATABASE_URL (Postgres), DATABASE_SCHEMA, RPC_URL, REGISTRY_ADDRESS, REGISTRY_START_BLOCK.
FROM node:24-slim AS bootstrap
ENV PNPM_HOME=/pnpm PATH=/pnpm:$PATH CI=true
RUN corepack enable
WORKDIR /app
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY packages/shared/package.json packages/shared/
COPY apps/indexer/package.json apps/indexer/
RUN pnpm install --frozen-lockfile --filter indexer...
COPY packages/shared packages/shared
COPY apps/indexer apps/indexer
WORKDIR /app/apps/indexer
RUN node scripts/build-batch.mjs
ENV NODE_ENV=production
EXPOSE 42069
CMD ["sh", "-c", "exec node node_modules/ponder/dist/esm/bin/ponder.js start --port ${PORT:-42069}"]

# The runtime needs only the bundle. Build --target bootstrap for a fresh database.
FROM node:24-slim AS batch
WORKDIR /app/apps/indexer
ENV NODE_ENV=production
COPY --from=bootstrap /app/apps/indexer/dist/batch.mjs dist/batch.mjs
USER node
EXPOSE 42069
CMD ["node", "dist/batch.mjs"]
