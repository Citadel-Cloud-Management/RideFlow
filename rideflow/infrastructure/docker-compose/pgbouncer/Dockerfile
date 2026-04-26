# ===========================================
# PgBouncer Dockerfile for RideFlow
# ===========================================
FROM alpine:3.19

# Install PgBouncer and dependencies
RUN apk add --no-cache \
    pgbouncer \
    ca-certificates \
    && rm -rf /var/cache/apk/*

# Create pgbouncer user and directories
RUN mkdir -p /etc/pgbouncer /var/log/pgbouncer /var/run/pgbouncer && \
    chown -R postgres:postgres /etc/pgbouncer /var/log/pgbouncer /var/run/pgbouncer

# Copy configuration files
COPY pgbouncer.ini /etc/pgbouncer/pgbouncer.ini
COPY userlist.txt /etc/pgbouncer/userlist.txt
COPY entrypoint.sh /entrypoint.sh

# Set permissions
RUN chmod 644 /etc/pgbouncer/pgbouncer.ini && \
    chmod 600 /etc/pgbouncer/userlist.txt && \
    chmod +x /entrypoint.sh && \
    chown -R postgres:postgres /etc/pgbouncer

# Switch to postgres user
USER postgres

# Expose PgBouncer port
EXPOSE 6432

# Health check
HEALTHCHECK --interval=30s --timeout=3s --start-period=10s --retries=3 \
    CMD psql -h 127.0.0.1 -p 6432 -U postgres -d pgbouncer -c "SHOW POOLS;" || exit 1

# Use custom entrypoint
ENTRYPOINT ["/entrypoint.sh"]
