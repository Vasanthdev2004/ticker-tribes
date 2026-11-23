# Ticker Tribes Telegram bot. Build from the repo root:
#   docker build -f apps/bot/Dockerfile -t tribes-bot .
# Needs at run time: BOT_TOKEN, INDEXER_URL, APP_URL, and a persistent disk mounted at /data.
FROM node:24-slim
ENV PNPM_HOME=/pnpm PATH=/pnpm:$PATH CI=true
RUN corepack enable
WORKDIR /app
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY packages/shared/package.json packages/shared/
COPY apps/bot/package.json apps/bot/
RUN pnpm install --frozen-lockfile --filter bot...
COPY packages/shared packages/shared
COPY apps/bot apps/bot
WORKDIR /app/apps/bot
ENV NODE_ENV=production BOT_STATE_FILE=/data/bot-state.json
VOLUME /data
CMD ["pnpm", "exec", "tsx", "src/main.ts"]
