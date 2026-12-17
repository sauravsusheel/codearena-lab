# Railway auto-detects this root Dockerfile for the CodeArena backend service.
FROM node:22-bookworm-slim

WORKDIR /app

# Install CA certificates for Neon/TLS and lightweight native runtimes for sandboxed execution fallback.
RUN apt-get update \
  && apt-get install -y --no-install-recommends ca-certificates python3 g++ \
  && rm -rf /var/lib/apt/lists/*

COPY package.json package-lock.json ./
RUN npm ci --omit=dev --omit=optional --no-audit --no-fund

COPY database_postgresql_schema.sql ./
COPY server ./server
COPY scripts ./scripts
COPY src/modules/team04_codearena/services/fallbackEvaluator.mjs ./src/modules/team04_codearena/services/fallbackEvaluator.mjs

# Railway binds external traffic to 0.0.0.0:$PORT and does not provide a Docker daemon socket.
ENV NODE_ENV=production
ENV CODEARENA_HOST=0.0.0.0
ENV CODEARENA_DOCKER=0
ENV CODEARENA_ALLOW_NATIVE_SANDBOX=1

EXPOSE 8787

CMD ["node", "server/index.mjs"]
