# ============================================
# Axiom API Server - Production Dockerfile
# ============================================
# Multi-stage build for minimal image size

# Stage 1: Install dependencies
FROM node:20-alpine AS deps
RUN apk add --no-cache libc6-compat
WORKDIR /app

# Install pnpm
RUN corepack enable && corepack prepare pnpm@9.15.4 --activate

# Copy workspace root files
COPY package.json pnpm-workspace.yaml pnpm-lock.yaml* ./
COPY apps/api/package.json ./apps/api/
COPY packages/shared/package.json ./packages/shared/
COPY packages/tax-engine/package.json ./packages/tax-engine/
COPY packages/aa-gateway/package.json ./packages/aa-gateway/
COPY packages/gst-reconciler/package.json ./packages/gst-reconciler/
COPY packages/blockchain/package.json ./packages/blockchain/
COPY packages/consent-manager/package.json ./packages/consent-manager/
COPY packages/uli-connector/package.json ./packages/uli-connector/

RUN pnpm install --frozen-lockfile --filter @axiom/api...

# Stage 2: Build TypeScript
FROM node:20-alpine AS builder
RUN corepack enable && corepack prepare pnpm@9.15.4 --activate
WORKDIR /app

COPY --from=deps /app/node_modules ./node_modules
COPY --from=deps /app/apps/api/node_modules ./apps/api/node_modules
COPY . .

# Generate Prisma client
RUN cd apps/api && npx prisma generate --schema=../../prisma/schema.prisma

# Build all packages and API
RUN pnpm --filter @axiom/shared build 2>/dev/null || true
RUN pnpm --filter @axiom/tax-engine build 2>/dev/null || true
RUN pnpm --filter @axiom/api build

# Stage 3: Production runtime
FROM node:20-alpine AS runner
RUN apk add --no-cache dumb-init curl
WORKDIR /app

ENV NODE_ENV=production
ENV PORT=4000

# Create non-root user
RUN addgroup --system --gid 1001 axiom && \
    adduser --system --uid 1001 axiom

# Copy built output
COPY --from=builder --chown=axiom:axiom /app/apps/api/dist ./dist
COPY --from=builder --chown=axiom:axiom /app/apps/api/node_modules ./node_modules
COPY --from=builder --chown=axiom:axiom /app/apps/api/package.json ./
COPY --from=builder --chown=axiom:axiom /app/prisma ./prisma
COPY --from=builder --chown=axiom:axiom /app/node_modules/.prisma ./node_modules/.prisma
COPY --from=builder --chown=axiom:axiom /app/node_modules/@prisma ./node_modules/@prisma

USER axiom

EXPOSE 4000

HEALTHCHECK --interval=30s --timeout=10s --start-period=15s --retries=3 \
  CMD curl -f http://localhost:4000/health || exit 1

CMD ["dumb-init", "node", "dist/server.js"]
