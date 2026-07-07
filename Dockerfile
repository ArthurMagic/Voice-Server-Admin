FROM node:24-alpine AS base
RUN corepack enable && corepack prepare pnpm@latest --activate

# ── Builder ──────────────────────────────────────────────
FROM base AS builder
WORKDIR /app
COPY pnpm-workspace.yaml package.json pnpm-lock.yaml ./
COPY tsconfig.base.json tsconfig.json ./
COPY lib/ ./lib/
COPY artifacts/api-server/ ./artifacts/api-server/
COPY artifacts/admin-ui/ ./artifacts/admin-ui/
COPY scripts/ ./scripts/

RUN pnpm install --frozen-lockfile

# Build libs
RUN pnpm run typecheck:libs

# Codegen
RUN pnpm --filter @workspace/api-spec run codegen

# Build API server
RUN pnpm --filter @workspace/api-server run build

# Build frontend
ARG BASE_PATH=/
ENV BASE_PATH=$BASE_PATH
ARG PORT=3001
ENV PORT=$PORT
RUN pnpm --filter @workspace/admin-ui run build

# ── Production image ─────────────────────────────────────
FROM node:24-alpine AS production
RUN corepack enable && corepack prepare pnpm@latest --activate
WORKDIR /app

# Copy API server dist + its node_modules
COPY --from=builder /app/artifacts/api-server/dist ./dist/
COPY --from=builder /app/artifacts/api-server/package.json ./
COPY --from=builder /app/node_modules ./node_modules/

# Copy built frontend into static serving dir
COPY --from=builder /app/artifacts/admin-ui/dist/public ./public/

RUN mkdir -p /app/logs

EXPOSE 3001
ENV NODE_ENV=production
CMD ["node", "--enable-source-maps", "./dist/index.mjs"]
