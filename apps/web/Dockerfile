# ============================================
# Axiom Web Frontend - Production Dockerfile
# ============================================
# Multi-stage build with Next.js standalone output

# Stage 1: Install dependencies
FROM node:20-alpine AS deps
RUN apk add --no-cache libc6-compat
WORKDIR /app

RUN corepack enable && corepack prepare pnpm@9.15.4 --activate

COPY package.json pnpm-workspace.yaml pnpm-lock.yaml* ./
COPY apps/web/package.json ./apps/web/
COPY packages/shared/package.json ./packages/shared/
COPY packages/tax-engine/package.json ./packages/tax-engine/

RUN pnpm install --frozen-lockfile --filter @axiom/web...

# Stage 2: Build Next.js
FROM node:20-alpine AS builder
RUN corepack enable && corepack prepare pnpm@9.15.4 --activate
WORKDIR /app

COPY --from=deps /app/node_modules ./node_modules
COPY --from=deps /app/apps/web/node_modules ./apps/web/node_modules
COPY . .

ENV NEXT_TELEMETRY_DISABLED=1
ENV NODE_ENV=production

RUN pnpm --filter @axiom/shared build 2>/dev/null || true
RUN pnpm --filter @axiom/web build

# Stage 3: Production runtime
FROM node:20-alpine AS runner
RUN apk add --no-cache dumb-init curl
WORKDIR /app

ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1
ENV PORT=3000
ENV HOSTNAME="0.0.0.0"

RUN addgroup --system --gid 1001 axiom && \
    adduser --system --uid 1001 axiom

# Copy Next.js standalone build
COPY --from=builder --chown=axiom:axiom /app/apps/web/.next/standalone ./
COPY --from=builder --chown=axiom:axiom /app/apps/web/.next/static ./apps/web/.next/static
COPY --from=builder --chown=axiom:axiom /app/apps/web/public ./apps/web/public

USER axiom

EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=10s --start-period=20s --retries=3 \
  CMD curl -f http://localhost:3000 || exit 1

CMD ["dumb-init", "node", "apps/web/server.js"]
