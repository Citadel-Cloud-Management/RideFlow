import axios from 'axios';
import Redis from 'ioredis';
import pino from 'pino';
import { config } from '../config';

// --- Types ---

interface AuditEntry {
  readonly id: string;
  readonly actor: string;
  readonly action: string;
  readonly resource: string;
  readonly details: Record<string, unknown>;
  readonly ipAddress: string;
  readonly timestamp: string;
}

interface AuditLogFilters {
  readonly actor?: string;
  readonly action?: string;
  readonly resource?: string;
  readonly startDate?: string;
  readonly endDate?: string;
  readonly page?: number;
  readonly limit?: number;
}

interface PaginatedAuditLog {
  readonly entries: ReadonlyArray<AuditEntry>;
  readonly total: number;
  readonly page: number;
  readonly limit: number;
}

interface LogActionParams {
  readonly actor: string;
  readonly action: string;
  readonly resource: string;
  readonly details: Record<string, unknown>;
  readonly ipAddress: string;
}

// --- Constants ---

const AUDIT_STREAM_KEY = 'saas-admin:audit-stream' as const;
const MAX_STREAM_LENGTH = 10000;

// --- Service ---

export class AuditService {
  private readonly logger: pino.Logger;

  constructor(
    private readonly redis: Redis,
    logger: pino.Logger
  ) {
    this.logger = logger.child({ service: 'AuditService' });
  }

  async logAction(params: Readonly<LogActionParams>): Promise<void> {
    const entry: AuditEntry = {
      id: generateId(),
      actor: params.actor,
      action: params.action,
      resource: params.resource,
      details: params.details,
      ipAddress: params.ipAddress,
      timestamp: new Date().toISOString(),
    };

    try {
      // Store in Redis stream for fast retrieval
      await this.redis.xadd(
        AUDIT_STREAM_KEY,
        'MAXLEN', '~', String(MAX_STREAM_LENGTH),
        '*',
        'data', JSON.stringify(entry)
      );

      // Forward to audit-service for persistent PostgreSQL storage
      await axios.post(`${config.services.tenant}/api/v1/audit`, entry, {
        timeout: 3000,
      }).catch((error) => {
        // Non-blocking: log warning but don't fail the operation
        this.logger.warn({ error: String(error), entryId: entry.id }, 'Failed to forward audit entry to persistent storage');
      });

      this.logger.info(
        { actor: entry.actor, action: entry.action, resource: entry.resource },
        'Audit entry recorded'
      );
    } catch (error) {
      this.logger.error({ error, entry }, 'Failed to record audit entry');
      throw error;
    }
  }

  async getAuditLog(filters: Readonly<AuditLogFilters>): Promise<PaginatedAuditLog> {
    const page = filters.page ?? 1;
    const limit = Math.min(filters.limit ?? config.pagination.defaultLimit, config.pagination.maxLimit);

    try {
      // Try persistent storage first
      const response = await axios.get(`${config.services.tenant}/api/v1/audit`, {
        params: {
          actor: filters.actor,
          action: filters.action,
          resource: filters.resource,
          startDate: filters.startDate,
          endDate: filters.endDate,
          page,
          limit,
        },
        timeout: 5000,
      });

      return {
        entries: response.data?.data ?? [],
        total: response.data?.meta?.total ?? 0,
        page,
        limit,
      };
    } catch (error) {
      this.logger.warn({ error: String(error) }, 'Falling back to Redis stream for audit log');

      // Fallback: read from Redis stream
      return this.getAuditLogFromStream(filters, page, limit);
    }
  }

  // --- Private helpers ---

  private async getAuditLogFromStream(
    filters: Readonly<AuditLogFilters>,
    page: number,
    limit: number
  ): Promise<PaginatedAuditLog> {
    const rawEntries = await this.redis.xrevrange(
      AUDIT_STREAM_KEY,
      '+',
      '-',
      'COUNT',
      String(MAX_STREAM_LENGTH)
    );

    const allEntries: AuditEntry[] = rawEntries
      .map(([_id, fields]) => {
        const dataIndex = fields.indexOf('data');
        if (dataIndex === -1) return null;
        try {
          return JSON.parse(fields[dataIndex + 1]) as AuditEntry;
        } catch {
          return null;
        }
      })
      .filter((entry): entry is AuditEntry => entry !== null);

    const filtered = allEntries.filter((entry) => {
      if (filters.actor && entry.actor !== filters.actor) return false;
      if (filters.action && entry.action !== filters.action) return false;
      if (filters.resource && !entry.resource.includes(filters.resource)) return false;
      if (filters.startDate && entry.timestamp < filters.startDate) return false;
      if (filters.endDate && entry.timestamp > filters.endDate) return false;
      return true;
    });

    const offset = (page - 1) * limit;
    const paginated = filtered.slice(offset, offset + limit);

    return {
      entries: paginated,
      total: filtered.length,
      page,
      limit,
    };
  }
}

// --- Helpers ---

function generateId(): string {
  const timestamp = Date.now().toString(36);
  const random = Math.random().toString(36).substring(2, 10);
  return `aud_${timestamp}${random}`;
}
