# OneSpec SDLC Studio — single-node production image
# For HA constraints see docs/DEPLOYMENT_HA.md (SQLite control plane is single-writer).
FROM node:22.19-bookworm-slim

ENV PNPM_HOME=/pnpm \
    PATH=/pnpm:$PATH \
    NEXT_TELEMETRY_DISABLED=1

RUN apt-get update \
  && apt-get install -y --no-install-recommends ca-certificates openssl \
  && rm -rf /var/lib/apt/lists/* \
  && corepack enable \
  && corepack prepare pnpm@10.30.3 --activate

WORKDIR /app

COPY package.json pnpm-lock.yaml ./
COPY prisma ./prisma
RUN pnpm install --frozen-lockfile

COPY . .
RUN pnpm prisma:generate \
  && pnpm build \
  && pnpm exec playwright install --with-deps chromium \
  && pnpm store prune

ENV NODE_ENV=production \
    PORT=3000 \
    FASTIFY_HOST=0.0.0.0 \
    FASTIFY_PORT=8080 \
    NEXT_PUBLIC_API_URL=http://127.0.0.1:8080

EXPOSE 3000 8080
VOLUME ["/app/.onespec-vault"]

HEALTHCHECK --interval=30s --timeout=5s --start-period=30s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:8080/health/ready').then((r) => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"

CMD ["pnpm", "start"]
