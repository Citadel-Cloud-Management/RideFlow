# ===========================================
# RideFlow Billing Service Dockerfile
# Multi-stage build for Node.js/TypeScript
# ===========================================

# -------------------------------------------
# Stage 1: Dependencies
# -------------------------------------------
FROM node:20-alpine AS deps

RUN apk add --no-cache python3 make g++ && \
    corepack enable && corepack prepare pnpm@latest --activate

WORKDIR /app

COPY package.json pnpm-lock.yaml* ./

RUN pnpm install --frozen-lockfile

# -------------------------------------------
# Stage 2: Builder
# -------------------------------------------
FROM node:20-alpine AS builder

WORKDIR /app

RUN corepack enable && corepack prepare pnpm@latest --activate

COPY --from=deps /app/node_modules ./node_modules/
COPY . .

# Generate Prisma client
RUN if [ -d "prisma" ]; then npx prisma generate; fi

RUN pnpm build

# -------------------------------------------
# Stage 3: Production
# -------------------------------------------
FROM node:20-alpine AS runner

LABEL org.opencontainers.image.source="https://github.com/rideflow/rideflow"
LABEL org.opencontainers.image.version="1.0.0"
LABEL org.opencontainers.image.description="RideFlow Billing Service"

WORKDIR /app

RUN addgroup -g 1001 -S appgroup && \
    adduser -S appuser -u 1001 -G appgroup

RUN corepack enable && corepack prepare pnpm@latest --activate

COPY package.json pnpm-lock.yaml* ./

RUN pnpm install --frozen-lockfile --prod && pnpm store prune

COPY --from=builder /app/dist ./dist

# Copy Prisma schema and generated client
COPY --from=builder /app/node_modules/.prisma ./node_modules/.prisma
COPY --from=builder /app/node_modules/@prisma ./node_modules/@prisma

RUN chown -R appuser:appgroup /app

ENV NODE_ENV=production
ENV PORT=3021

USER appuser

EXPOSE 3021

HEALTHCHECK --interval=30s --timeout=10s --start-period=5s --retries=3 \
    CMD wget --no-verbose --tries=1 --spider http://localhost:3021/health || exit 1

CMD ["node", "dist/index.js"]
