# ===========================================
# RideFlow Go Service Dockerfile
# Multi-stage build
# ===========================================

# ===========================================
# Stage 1: Build
# ===========================================
FROM golang:1.21-alpine AS builder

# Install build dependencies
RUN apk add --no-cache git ca-certificates tzdata

WORKDIR /app

# Copy go mod files
ARG SERVICE_NAME
COPY backend/services/${SERVICE_NAME}/go.mod ./
COPY backend/services/${SERVICE_NAME}/go.sum ./

# Download dependencies
RUN go mod download

# Copy source code
COPY backend/services/${SERVICE_NAME}/ ./

# Build binary
RUN CGO_ENABLED=0 GOOS=linux GOARCH=amd64 go build \
    -ldflags="-w -s -X main.Version=$(git describe --tags --always --dirty 2>/dev/null || echo 'dev')" \
    -o /bin/service ./cmd/server

# ===========================================
# Stage 2: Production
# ===========================================
FROM alpine:3.19 AS production

# Install ca-certificates for HTTPS
RUN apk --no-cache add ca-certificates tzdata wget

# Create non-root user
RUN addgroup -g 1001 -S appgroup && \
    adduser -u 1001 -S appuser -G appgroup

WORKDIR /app

# Copy binary from builder
COPY --from=builder /bin/service ./service

# Set ownership
RUN chown -R appuser:appgroup /app

# Set environment
ENV ENVIRONMENT=production

# Health check
HEALTHCHECK --interval=30s --timeout=10s --start-period=5s --retries=3 \
    CMD wget --no-verbose --tries=1 --spider http://localhost:${PORT:-8080}/health || exit 1

# Switch to non-root user
USER appuser

# Expose port
EXPOSE 8080

# Start application
ENTRYPOINT ["./service"]
