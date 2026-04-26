/**
 * Connection Pool Configuration
 * Optimized PgBouncer/Prisma pool settings with health monitoring
 */

import { logger } from '../observability/logger';

export interface PoolConfig {
  min: number;
  max: number;
  acquireTimeoutMillis: number;
  createTimeoutMillis: number;
  destroyTimeoutMillis: number;
  idleTimeoutMillis: number;
  reapIntervalMillis: number;
  createRetryIntervalMillis: number;
  connectionTimeoutMillis: number;
}

export interface ServicePoolRecommendation {
  service: string;
  poolSize: number;
  reasoning: string;
  config: PoolConfig;
}

/**
 * Get optimized pool configuration based on service type
 */
export function getPoolConfig(serviceType: string): PoolConfig {
  const configs: Record<string, PoolConfig> = {
    // High-traffic services (API Gateway, Ride Service)
    'high-traffic': {
      min: 10,
      max: 50,
      acquireTimeoutMillis: 30000,
      createTimeoutMillis: 30000,
      destroyTimeoutMillis: 5000,
      idleTimeoutMillis: 30000,
      reapIntervalMillis: 1000,
      createRetryIntervalMillis: 200,
      connectionTimeoutMillis: 2000,
    },

    // Medium-traffic services (Auth, User, Driver)
    'medium-traffic': {
      min: 5,
      max: 30,
      acquireTimeoutMillis: 30000,
      createTimeoutMillis: 30000,
      destroyTimeoutMillis: 5000,
      idleTimeoutMillis: 30000,
      reapIntervalMillis: 1000,
      createRetryIntervalMillis: 200,
      connectionTimeoutMillis: 2000,
    },

    // Low-traffic services (Analytics, Reports)
    'low-traffic': {
      min: 2,
      max: 10,
      acquireTimeoutMillis: 30000,
      createTimeoutMillis: 30000,
      destroyTimeoutMillis: 5000,
      idleTimeoutMillis: 60000,
      reapIntervalMillis: 1000,
      createRetryIntervalMillis: 200,
      connectionTimeoutMillis: 2000,
    },

    // Background job services
    'background-jobs': {
      min: 2,
      max: 20,
      acquireTimeoutMillis: 60000,
      createTimeoutMillis: 30000,
      destroyTimeoutMillis: 5000,
      idleTimeoutMillis: 120000,
      reapIntervalMillis: 1000,
      createRetryIntervalMillis: 200,
      connectionTimeoutMillis: 5000,
    },

    // Real-time services (WebSocket, Matching)
    'real-time': {
      min: 8,
      max: 40,
      acquireTimeoutMillis: 10000,
      createTimeoutMillis: 30000,
      destroyTimeoutMillis: 5000,
      idleTimeoutMillis: 20000,
      reapIntervalMillis: 500,
      createRetryIntervalMillis: 100,
      connectionTimeoutMillis: 1000,
    },
  };

  return configs[serviceType] || configs['medium-traffic'];
}

/**
 * Get per-service pool size recommendations
 */
export function getServicePoolRecommendations(): ServicePoolRecommendation[] {
  return [
    {
      service: 'api-gateway',
      poolSize: 50,
      reasoning: 'High request volume, handles all incoming traffic',
      config: getPoolConfig('high-traffic'),
    },
    {
      service: 'ride-service',
      poolSize: 50,
      reasoning: 'Core service with high read/write operations',
      config: getPoolConfig('high-traffic'),
    },
    {
      service: 'matching-service',
      poolSize: 40,
      reasoning: 'Real-time matching requires responsive connections',
      config: getPoolConfig('real-time'),
    },
    {
      service: 'auth-service',
      poolSize: 30,
      reasoning: 'Moderate traffic for authentication and authorization',
      config: getPoolConfig('medium-traffic'),
    },
    {
      service: 'user-service',
      poolSize: 30,
      reasoning: 'Frequent user profile queries',
      config: getPoolConfig('medium-traffic'),
    },
    {
      service: 'driver-service',
      poolSize: 30,
      reasoning: 'Driver location updates and availability checks',
      config: getPoolConfig('medium-traffic'),
    },
    {
      service: 'payment-service',
      poolSize: 30,
      reasoning: 'Payment processing and transaction queries',
      config: getPoolConfig('medium-traffic'),
    },
    {
      service: 'notification-service',
      poolSize: 20,
      reasoning: 'Async notification processing',
      config: getPoolConfig('background-jobs'),
    },
    {
      service: 'analytics-service',
      poolSize: 10,
      reasoning: 'Lower priority, batch processing',
      config: getPoolConfig('low-traffic'),
    },
    {
      service: 'admin-service',
      poolSize: 10,
      reasoning: 'Lower traffic from admin users',
      config: getPoolConfig('low-traffic'),
    },
  ];
}

/**
 * Calculate optimal pool size based on system resources
 */
export function calculateOptimalPoolSize(options: {
  availableCPUs: number;
  totalServices: number;
  maxDatabaseConnections: number;
}): number {
  const { availableCPUs, totalServices, maxDatabaseConnections } = options;

  // Formula: (maxConnections - reserved) / totalServices
  // Reserve 20% for system overhead and PgBouncer
  const reservedConnections = Math.floor(maxDatabaseConnections * 0.2);
  const availableConnections = maxDatabaseConnections - reservedConnections;

  const poolSize = Math.floor(availableConnections / totalServices);

  // Ensure minimum pool size
  const minPoolSize = Math.max(2, availableCPUs);

  return Math.max(poolSize, minPoolSize);
}

/**
 * PgBouncer configuration generator
 */
export function generatePgBouncerConfig(options: {
  maxClientConnections: number;
  defaultPoolSize: number;
  defaultPoolMode: 'session' | 'transaction' | 'statement';
}): string {
  const { maxClientConnections, defaultPoolSize, defaultPoolMode } = options;

  return `
[databases]
rideflow = host=postgres port=5432 dbname=rideflow

[pgbouncer]
listen_addr = *
listen_port = 6432
auth_type = md5
auth_file = /etc/pgbouncer/userlist.txt

# Pool Configuration
pool_mode = ${defaultPoolMode}
default_pool_size = ${defaultPoolSize}
min_pool_size = ${Math.floor(defaultPoolSize * 0.2)}
reserve_pool_size = ${Math.floor(defaultPoolSize * 0.3)}
reserve_pool_timeout = 3
max_client_conn = ${maxClientConnections}
max_db_connections = ${defaultPoolSize * 2}
max_user_connections = ${maxClientConnections}

# Connection Limits
server_lifetime = 3600
server_idle_timeout = 600
server_connect_timeout = 15
server_login_retry = 15

# Query Timeouts
query_timeout = 120
query_wait_timeout = 120
client_idle_timeout = 0
idle_transaction_timeout = 60

# Performance Tuning
server_reset_query = DISCARD ALL
server_reset_query_always = 0
server_check_query = SELECT 1
server_check_delay = 30
server_fast_close = 0

# Logging
log_connections = 1
log_disconnections = 1
log_pooler_errors = 1
stats_period = 60

# Administration
admin_users = pgbouncer_admin
stats_users = pgbouncer_stats

# TLS/SSL (if needed)
;client_tls_sslmode = disable
;server_tls_sslmode = disable
`.trim();
}

/**
 * Prisma connection pool configuration
 */
export function getPrismaConnectionUrl(options: {
  host: string;
  port: number;
  database: string;
  username: string;
  password: string;
  poolConfig: PoolConfig;
  usePgBouncer?: boolean;
}): string {
  const { host, port, database, username, password, poolConfig, usePgBouncer } = options;

  const params = new URLSearchParams({
    schema: 'public',
    connection_limit: poolConfig.max.toString(),
    pool_timeout: (poolConfig.acquireTimeoutMillis / 1000).toString(),
    connect_timeout: (poolConfig.connectionTimeoutMillis / 1000).toString(),
  });

  // PgBouncer-specific settings
  if (usePgBouncer) {
    params.set('pgbouncer', 'true');
    params.set('statement_cache_size', '0'); // Disable prepared statements for PgBouncer
  }

  return `postgresql://${username}:${password}@${host}:${port}/${database}?${params.toString()}`;
}

/**
 * Connection Pool Health Monitor
 */
export class ConnectionPoolMonitor {
  private checkInterval: NodeJS.Timeout | null = null;
  private alerts: Array<{ timestamp: Date; message: string; severity: 'warning' | 'error' }> = [];

  constructor(
    private prisma: any,
    private config: PoolConfig
  ) {}

  /**
   * Start monitoring connection pool health
   */
  startMonitoring(intervalMs = 60000): void {
    this.checkInterval = setInterval(() => {
      this.checkPoolHealth().catch(err => {
        logger.error('Pool health check failed', { error: err });
      });
    }, intervalMs);

    logger.info('Connection pool monitoring started', {
      interval: intervalMs,
      maxConnections: this.config.max,
    });
  }

  /**
   * Stop monitoring
   */
  stopMonitoring(): void {
    if (this.checkInterval) {
      clearInterval(this.checkInterval);
      this.checkInterval = null;
      logger.info('Connection pool monitoring stopped');
    }
  }

  /**
   * Check pool health
   */
  private async checkPoolHealth(): Promise<void> {
    try {
      // Get pool metrics (implementation depends on database client)
      const metrics = await this.getPoolMetrics();

      // Check for exhaustion
      if (metrics.activeConnections >= this.config.max * 0.9) {
        this.addAlert('warning', `Pool nearing exhaustion: ${metrics.activeConnections}/${this.config.max}`);
      }

      if (metrics.activeConnections >= this.config.max) {
        this.addAlert('error', `Pool exhausted: ${metrics.activeConnections}/${this.config.max}`);
      }

      // Check for idle connections
      if (metrics.idleConnections > this.config.max * 0.5) {
        this.addAlert('warning', `High idle connections: ${metrics.idleConnections}/${this.config.max}`);
      }

      // Check for connection errors
      if (metrics.errorRate > 0.05) {
        this.addAlert('error', `High connection error rate: ${(metrics.errorRate * 100).toFixed(2)}%`);
      }

      // Log metrics
      logger.info('Connection pool metrics', metrics);
    } catch (error) {
      logger.error('Failed to check pool health', { error });
    }
  }

  /**
   * Get pool metrics
   */
  private async getPoolMetrics(): Promise<{
    activeConnections: number;
    idleConnections: number;
    waitingRequests: number;
    totalConnections: number;
    errorRate: number;
  }> {
    // Query PostgreSQL for connection stats
    const result = await this.prisma.$queryRaw`
      SELECT
        count(*) FILTER (WHERE state = 'active') as active,
        count(*) FILTER (WHERE state = 'idle') as idle,
        count(*) as total
      FROM pg_stat_activity
      WHERE datname = current_database()
    `;

    const stats = result[0] || { active: 0, idle: 0, total: 0 };

    return {
      activeConnections: Number(stats.active) || 0,
      idleConnections: Number(stats.idle) || 0,
      waitingRequests: 0, // Not directly available
      totalConnections: Number(stats.total) || 0,
      errorRate: 0, // Would need to track separately
    };
  }

  /**
   * Add alert
   */
  private addAlert(severity: 'warning' | 'error', message: string): void {
    const alert = {
      timestamp: new Date(),
      message,
      severity,
    };

    this.alerts.push(alert);

    // Keep only last 100 alerts
    if (this.alerts.length > 100) {
      this.alerts.shift();
    }

    // Log alert - map 'warning' to 'warn' for pino compatibility
    const logLevel = severity === 'warning' ? 'warn' : severity;
    logger[logLevel]('Connection pool alert', alert);
  }

  /**
   * Get recent alerts
   */
  getAlerts(limit = 10): typeof this.alerts {
    return this.alerts.slice(-limit);
  }

  /**
   * Clear alerts
   */
  clearAlerts(): void {
    this.alerts = [];
  }
}

/**
 * Export pool configuration as environment variables
 */
export function exportPoolConfigAsEnv(serviceName: string, config: PoolConfig): Record<string, string> {
  const prefix = `DB_POOL_${serviceName.toUpperCase().replace(/-/g, '_')}`;

  return {
    [`${prefix}_MIN`]: config.min.toString(),
    [`${prefix}_MAX`]: config.max.toString(),
    [`${prefix}_ACQUIRE_TIMEOUT`]: config.acquireTimeoutMillis.toString(),
    [`${prefix}_CREATE_TIMEOUT`]: config.createTimeoutMillis.toString(),
    [`${prefix}_IDLE_TIMEOUT`]: config.idleTimeoutMillis.toString(),
    [`${prefix}_CONNECTION_TIMEOUT`]: config.connectionTimeoutMillis.toString(),
  };
}
