#!/bin/sh
# ===========================================
# PgBouncer Entrypoint Script
# ===========================================
# Dynamically generates userlist.txt from environment variables

set -e

echo "Configuring PgBouncer..."

# Generate userlist.txt from environment variables
if [ -n "$POSTGRES_USER" ] && [ -n "$POSTGRES_PASSWORD" ]; then
    echo "Generating userlist.txt..."

    # Generate MD5 hash: md5 + md5(password + username)
    POSTGRES_MD5=$(echo -n "$POSTGRES_PASSWORD$POSTGRES_USER" | md5sum | cut -d' ' -f1)

    # Create userlist.txt
    cat > /etc/pgbouncer/userlist.txt <<EOF
"$POSTGRES_USER" "md5$POSTGRES_MD5"
EOF

    chmod 600 /etc/pgbouncer/userlist.txt
    echo "userlist.txt generated successfully"
else
    echo "Warning: POSTGRES_USER or POSTGRES_PASSWORD not set"
    echo "Using default userlist.txt"
fi

# Update pgbouncer.ini with database host if DB_HOST is set
if [ -n "$DB_HOST" ]; then
    sed -i "s/host=postgres/host=$DB_HOST/g" /etc/pgbouncer/pgbouncer.ini
fi

# Update pool settings if provided
if [ -n "$MAX_CLIENT_CONN" ]; then
    sed -i "s/max_client_conn = .*/max_client_conn = $MAX_CLIENT_CONN/" /etc/pgbouncer/pgbouncer.ini
fi

if [ -n "$DEFAULT_POOL_SIZE" ]; then
    sed -i "s/default_pool_size = .*/default_pool_size = $DEFAULT_POOL_SIZE/" /etc/pgbouncer/pgbouncer.ini
fi

if [ -n "$MIN_POOL_SIZE" ]; then
    sed -i "s/min_pool_size = .*/min_pool_size = $MIN_POOL_SIZE/" /etc/pgbouncer/pgbouncer.ini
fi

if [ -n "$RESERVE_POOL_SIZE" ]; then
    sed -i "s/reserve_pool_size = .*/reserve_pool_size = $RESERVE_POOL_SIZE/" /etc/pgbouncer/pgbouncer.ini
fi

if [ -n "$POOL_MODE" ]; then
    sed -i "s/pool_mode = .*/pool_mode = $POOL_MODE/" /etc/pgbouncer/pgbouncer.ini
fi

echo "PgBouncer configuration complete"
echo "Starting PgBouncer..."

# Start PgBouncer
exec /usr/bin/pgbouncer /etc/pgbouncer/pgbouncer.ini
