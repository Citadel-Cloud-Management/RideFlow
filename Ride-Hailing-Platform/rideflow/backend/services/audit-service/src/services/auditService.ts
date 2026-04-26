import { PrismaClient, ActorType, ActionCategory, AuditStatus } from '@prisma/client';
import { logger } from '../config/logger';
import { config } from '../config';
import Redis from 'ioredis';

const prisma = new PrismaClient();
let redis: Redis | null = null;

const getRedis = (): Redis => {
  if (!redis) {
    redis = new Redis(config.redis.url, {
      maxRetriesPerRequest: 3,
    });
  }
  return redis;
};

export interface CreateAuditLogInput {
  actorId?: string;
  actorType?: ActorType;
  actorEmail?: string;
  actorIp?: string;
  actorUserAgent?: string;
  action: string;
  actionCategory: ActionCategory;
  resourceType: string;
  resourceId?: string;
  tenantId?: string;
  requestId?: string;
  sessionId?: string;
  oldValues?: Record<string, any>;
  newValues?: Record<string, any>;
  metadata?: Record<string, any>;
  status?: AuditStatus;
  errorMessage?: string;
}

export interface QueryAuditLogsInput {
  actorId?: string;
  action?: string;
  actionCategory?: ActionCategory;
  resourceType?: string;
  resourceId?: string;
  tenantId?: string;
  requestId?: string;
  status?: AuditStatus;
  startDate?: Date;
  endDate?: Date;
  limit?: number;
  offset?: number;
  sortOrder?: 'asc' | 'desc';
}

export interface AuditLogStats {
  totalLogs: number;
  byCategory: Record<string, number>;
  byStatus: Record<string, number>;
  topActions: { action: string; count: number }[];
  topActors: { actorId: string; count: number }[];
}

class AuditService {
  /**
   * Create a new audit log entry
   */
  async createLog(input: CreateAuditLogInput): Promise<string> {
    try {
      // Calculate expiration based on category
      const retentionDays = this.getRetentionDays(input.actionCategory, input.tenantId);
      const expiresAt = new Date();
      expiresAt.setDate(expiresAt.getDate() + retentionDays);

      const log = await prisma.auditLog.create({
        data: {
          actor_id: input.actorId,
          actor_type: input.actorType || ActorType.user,
          actor_email: input.actorEmail,
          actor_ip: input.actorIp,
          actor_user_agent: input.actorUserAgent,
          action: input.action,
          action_category: input.actionCategory,
          resource_type: input.resourceType,
          resource_id: input.resourceId,
          tenant_id: input.tenantId,
          request_id: input.requestId,
          session_id: input.sessionId,
          old_values: input.oldValues,
          new_values: input.newValues,
          metadata: input.metadata,
          status: input.status || AuditStatus.success,
          error_message: input.errorMessage,
          retention_days: retentionDays,
          expires_at: expiresAt,
        },
      });

      // Invalidate any cached stats
      await this.invalidateStatsCache(input.tenantId);

      logger.debug({ logId: log.id, action: input.action }, 'Audit log created');

      return log.id;
    } catch (error: any) {
      logger.error({ error: error.message, input }, 'Failed to create audit log');
      throw error;
    }
  }

  /**
   * Create multiple audit log entries (batch)
   */
  async createLogs(inputs: CreateAuditLogInput[]): Promise<number> {
    try {
      const data = inputs.map((input) => {
        const retentionDays = this.getRetentionDays(input.actionCategory, input.tenantId);
        const expiresAt = new Date();
        expiresAt.setDate(expiresAt.getDate() + retentionDays);

        return {
          actor_id: input.actorId,
          actor_type: input.actorType || ActorType.user,
          actor_email: input.actorEmail,
          actor_ip: input.actorIp,
          actor_user_agent: input.actorUserAgent,
          action: input.action,
          action_category: input.actionCategory,
          resource_type: input.resourceType,
          resource_id: input.resourceId,
          tenant_id: input.tenantId,
          request_id: input.requestId,
          session_id: input.sessionId,
          old_values: input.oldValues,
          new_values: input.newValues,
          metadata: input.metadata,
          status: input.status || AuditStatus.success,
          error_message: input.errorMessage,
          retention_days: retentionDays,
          expires_at: expiresAt,
        };
      });

      const result = await prisma.auditLog.createMany({ data });

      // Invalidate cache for all affected tenants
      const tenantIds = [...new Set(inputs.map((i) => i.tenantId).filter(Boolean))];
      await Promise.all(tenantIds.map((id) => this.invalidateStatsCache(id)));

      logger.debug({ count: result.count }, 'Batch audit logs created');

      return result.count;
    } catch (error: any) {
      logger.error({ error: error.message }, 'Failed to create batch audit logs');
      throw error;
    }
  }

  /**
   * Query audit logs with filters
   */
  async queryLogs(input: QueryAuditLogsInput) {
    const limit = Math.min(input.limit || config.pagination.defaultLimit, config.pagination.maxLimit);
    const offset = input.offset || 0;

    const where: any = {};

    if (input.actorId) where.actor_id = input.actorId;
    if (input.action) where.action = { contains: input.action, mode: 'insensitive' };
    if (input.actionCategory) where.action_category = input.actionCategory;
    if (input.resourceType) where.resource_type = input.resourceType;
    if (input.resourceId) where.resource_id = input.resourceId;
    if (input.tenantId) where.tenant_id = input.tenantId;
    if (input.requestId) where.request_id = input.requestId;
    if (input.status) where.status = input.status;

    if (input.startDate || input.endDate) {
      where.timestamp = {};
      if (input.startDate) where.timestamp.gte = input.startDate;
      if (input.endDate) where.timestamp.lte = input.endDate;
    }

    const [logs, total] = await Promise.all([
      prisma.auditLog.findMany({
        where,
        orderBy: { timestamp: input.sortOrder || 'desc' },
        take: limit,
        skip: offset,
      }),
      prisma.auditLog.count({ where }),
    ]);

    return {
      logs: logs.map(this.formatLog),
      pagination: {
        total,
        limit,
        offset,
        hasMore: offset + logs.length < total,
      },
    };
  }

  /**
   * Get a single audit log by ID
   */
  async getLog(id: string, tenantId?: string) {
    const where: any = { id };
    if (tenantId) where.tenant_id = tenantId;

    const log = await prisma.auditLog.findFirst({ where });
    return log ? this.formatLog(log) : null;
  }

  /**
   * Get audit log statistics
   */
  async getStats(tenantId?: string, startDate?: Date, endDate?: Date): Promise<AuditLogStats> {
    const cacheKey = `audit:stats:${tenantId || 'global'}:${startDate?.toISOString() || ''}:${endDate?.toISOString() || ''}`;

    // Try cache first
    try {
      const cached = await getRedis().get(cacheKey);
      if (cached) {
        return JSON.parse(cached);
      }
    } catch {
      // Continue without cache
    }

    const where: any = {};
    if (tenantId) where.tenant_id = tenantId;
    if (startDate || endDate) {
      where.timestamp = {};
      if (startDate) where.timestamp.gte = startDate;
      if (endDate) where.timestamp.lte = endDate;
    }

    const [total, byCategory, byStatus, topActions, topActors] = await Promise.all([
      prisma.auditLog.count({ where }),
      prisma.auditLog.groupBy({
        by: ['action_category'],
        where,
        _count: true,
      }),
      prisma.auditLog.groupBy({
        by: ['status'],
        where,
        _count: true,
      }),
      prisma.auditLog.groupBy({
        by: ['action'],
        where,
        _count: true,
        orderBy: { _count: { action: 'desc' } },
        take: 10,
      }),
      prisma.auditLog.groupBy({
        by: ['actor_id'],
        where: { ...where, actor_id: { not: null } },
        _count: true,
        orderBy: { _count: { actor_id: 'desc' } },
        take: 10,
      }),
    ]);

    const stats: AuditLogStats = {
      totalLogs: total,
      byCategory: Object.fromEntries(byCategory.map((c) => [c.action_category, c._count])),
      byStatus: Object.fromEntries(byStatus.map((s) => [s.status, s._count])),
      topActions: topActions.map((a) => ({ action: a.action, count: a._count })),
      topActors: topActors.map((a) => ({ actorId: a.actor_id!, count: a._count })),
    };

    // Cache for 5 minutes
    try {
      await getRedis().setex(cacheKey, 300, JSON.stringify(stats));
    } catch {
      // Continue without caching
    }

    return stats;
  }

  /**
   * Get retention policy for a tenant
   */
  async getRetentionPolicy(tenantId?: string) {
    const policy = await prisma.auditRetentionPolicy.findFirst({
      where: { tenant_id: tenantId || null },
    });

    if (policy) {
      return {
        securityDays: policy.security_days,
        financialDays: policy.financial_days,
        operationalDays: policy.operational_days,
        systemDays: policy.system_days,
      };
    }

    // Return defaults
    return {
      securityDays: config.retention.security,
      financialDays: config.retention.financial,
      operationalDays: config.retention.operational,
      systemDays: config.retention.system,
    };
  }

  /**
   * Update retention policy for a tenant
   */
  async updateRetentionPolicy(
    tenantId: string | null,
    policy: {
      securityDays?: number;
      financialDays?: number;
      operationalDays?: number;
      systemDays?: number;
    }
  ) {
    const result = await prisma.auditRetentionPolicy.upsert({
      where: { tenant_id: tenantId || 'global-default' },
      update: {
        security_days: policy.securityDays,
        financial_days: policy.financialDays,
        operational_days: policy.operationalDays,
        system_days: policy.systemDays,
      },
      create: {
        tenant_id: tenantId,
        security_days: policy.securityDays || config.retention.security,
        financial_days: policy.financialDays || config.retention.financial,
        operational_days: policy.operationalDays || config.retention.operational,
        system_days: policy.systemDays || config.retention.system,
      },
    });

    return {
      securityDays: result.security_days,
      financialDays: result.financial_days,
      operationalDays: result.operational_days,
      systemDays: result.system_days,
    };
  }

  /**
   * Cleanup expired audit logs
   */
  async cleanupExpiredLogs(): Promise<number> {
    const result = await prisma.auditLog.deleteMany({
      where: {
        expires_at: { lte: new Date() },
      },
    });

    logger.info({ deletedCount: result.count }, 'Cleaned up expired audit logs');

    return result.count;
  }

  /**
   * Export audit logs to JSON
   */
  async exportLogs(input: QueryAuditLogsInput): Promise<any[]> {
    // Override limit for export
    const exportInput = { ...input, limit: config.pagination.maxLimit, offset: 0 };
    const allLogs: any[] = [];
    let hasMore = true;

    while (hasMore) {
      const result = await this.queryLogs(exportInput);
      allLogs.push(...result.logs);
      hasMore = result.pagination.hasMore;
      exportInput.offset = (exportInput.offset || 0) + result.logs.length;

      // Safety limit
      if (allLogs.length >= 100000) {
        logger.warn('Export limit reached (100,000 records)');
        break;
      }
    }

    return allLogs;
  }

  // Private helpers

  private getRetentionDays(category: ActionCategory, tenantId?: string): number {
    // TODO: Implement tenant-specific retention lookup
    switch (category) {
      case ActionCategory.security:
      case ActionCategory.authentication:
      case ActionCategory.authorization:
        return config.retention.security;
      case ActionCategory.financial:
        return config.retention.financial;
      case ActionCategory.operational:
      case ActionCategory.data_mutation:
      case ActionCategory.data_access:
        return config.retention.operational;
      case ActionCategory.system:
      default:
        return config.retention.system;
    }
  }

  private async invalidateStatsCache(tenantId?: string): Promise<void> {
    try {
      const pattern = `audit:stats:${tenantId || 'global'}:*`;
      const keys = await getRedis().keys(pattern);
      if (keys.length > 0) {
        await getRedis().del(...keys);
      }
    } catch {
      // Continue without cache invalidation
    }
  }

  private formatLog(log: any) {
    return {
      id: log.id,
      timestamp: log.timestamp,
      actor: {
        id: log.actor_id,
        type: log.actor_type,
        email: log.actor_email,
        ip: log.actor_ip,
        userAgent: log.actor_user_agent,
      },
      action: log.action,
      actionCategory: log.action_category,
      resource: {
        type: log.resource_type,
        id: log.resource_id,
      },
      tenantId: log.tenant_id,
      requestId: log.request_id,
      sessionId: log.session_id,
      changes: {
        old: log.old_values,
        new: log.new_values,
      },
      metadata: log.metadata,
      status: log.status,
      errorMessage: log.error_message,
      retentionDays: log.retention_days,
      expiresAt: log.expires_at,
    };
  }
}

export const auditService = new AuditService();
