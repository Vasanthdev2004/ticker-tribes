# Ticker Tribes indexer (Ponder). Build from the repo root:
#   docker build -f apps/indexer/Dockerfile -t tribes-indexer .
# Needs at run time: DATABASE_URL (Postgres), DATABASE_SCHEMA, RPC_URL, REGISTRY_ADDRESS, REGISTRY_START_BLOCK.
FROM node:24-slim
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
ENV NODE_ENV=production
EXPOSE 42069
# The host sets PORT (Railway, Render, Fly); locally it is 42069.
CMD ["sh", "-c", "pnpm exec ponder start --port ${PORT:-42069}"]
