# A host's release page for a Ticker Tribes Drop. Build from this folder:
#   docker build -t drop-host . && docker run -p 8787:8787 -e DROP_PROOF_URL=... -e DROP_RULES_HASH=... -e RELEASE_FILE=./release.example.md drop-host
FROM node:22-slim
WORKDIR /app
COPY package.json ./
RUN npm install --omit=dev --no-audit --no-fund
COPY server.mjs verify.mjs release.example.md ./
ENV NODE_ENV=production
EXPOSE 8787
CMD ["node", "server.mjs"]
