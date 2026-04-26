import Redis from 'ioredis';
import { config } from '../config/index';
import { logger } from '../config/logger';
import {
  AdminUser,
  AdminRole,
  AdminPermission,
  Promotion,
  SupportTicket,
  TicketMessage,
  AuditLog,
} from '../types/index';

// ===========================================
// REDIS CLIENT
// ===========================================

export const redis = new Redis({
  host: config.redis.host,
  port: config.redis.port,
  password: config.redis.password,
  retryStrategy: (times) => {
    const delay = Math.min(times * 50, 2000);
    return delay;
  },
});

redis.on('connect', () => {
  logger.info('Connected to Redis');
});

redis.on('error', (error) => {
  logger.error({ error }, 'Redis connection error');
});

// Export a function to get the redis instance
export function getRedis(): Redis {
  return redis;
}

// ===========================================
// KEY PATTERNS
// ===========================================

const KEYS = {
  admin: (id: string) => `admin:user:${id}`,
  adminByEmail: (email: string) => `admin:email:${email}`,
  adminList: 'admin:list',
  promotion: (id: string) => `admin:promotion:${id}`,
  promotionByCode: (code: string) => `admin:promo_code:${code}`,
  promotionList: 'admin:promotions',
  ticket: (id: string) => `admin:ticket:${id}`,
  ticketMessages: (ticketId: string) => `admin:ticket_messages:${ticketId}`,
  ticketList: 'admin:tickets',
  auditLog: (id: string) => `admin:audit:${id}`,
  auditList: 'admin:audit_list',
  stats: (key: string) => `admin:stats:${key}`,
};

// ===========================================
// ADMIN USER STORE
// ===========================================

export const adminStore = {
  async save(admin: AdminUser): Promise<void> {
    const key = KEYS.admin(admin.id);
    const data = {
      ...admin,
      permissions: JSON.stringify(admin.permissions),
      lastLoginAt: admin.lastLoginAt?.toISOString(),
      createdAt: admin.createdAt.toISOString(),
      updatedAt: admin.updatedAt.toISOString(),
    };

    const pipeline = redis.pipeline();
    pipeline.hset(key, data as any);
    pipeline.set(KEYS.adminByEmail(admin.email.toLowerCase()), admin.id);
    pipeline.sadd(KEYS.adminList, admin.id);
    await pipeline.exec();
  },

  async getById(id: string): Promise<AdminUser | null> {
    const data = await redis.hgetall(KEYS.admin(id));
    if (!data || Object.keys(data).length === 0) return null;
    return parseAdmin(data);
  },

  async getByEmail(email: string): Promise<AdminUser | null> {
    const adminId = await redis.get(KEYS.adminByEmail(email.toLowerCase()));
    if (!adminId) return null;
    return this.getById(adminId);
  },

  async getAll(): Promise<AdminUser[]> {
    const ids = await redis.smembers(KEYS.adminList);
    const admins: AdminUser[] = [];

    for (const id of ids) {
      const admin = await this.getById(id);
      if (admin) admins.push(admin);
    }

    return admins;
  },

  async updateLastLogin(id: string): Promise<void> {
    await redis.hset(KEYS.admin(id), 'lastLoginAt', new Date().toISOString());
  },

  async delete(id: string): Promise<void> {
    const admin = await this.getById(id);
    if (!admin) return;

    const pipeline = redis.pipeline();
    pipeline.del(KEYS.admin(id));
    pipeline.del(KEYS.adminByEmail(admin.email.toLowerCase()));
    pipeline.srem(KEYS.adminList, id);
    await pipeline.exec();
  },
};

// ===========================================
// PROMOTION STORE
// ===========================================

export const promotionStore = {
  async save(promotion: Promotion): Promise<void> {
    const key = KEYS.promotion(promotion.id);
    const data = {
      ...promotion,
      startDate: promotion.startDate.toISOString(),
      endDate: promotion.endDate.toISOString(),
      createdAt: promotion.createdAt.toISOString(),
    };

    const pipeline = redis.pipeline();
    pipeline.hset(key, data as any);
    pipeline.set(KEYS.promotionByCode(promotion.code.toUpperCase()), promotion.id);
    pipeline.sadd(KEYS.promotionList, promotion.id);
    await pipeline.exec();
  },

  async getById(id: string): Promise<Promotion | null> {
    const data = await redis.hgetall(KEYS.promotion(id));
    if (!data || Object.keys(data).length === 0) return null;
    return parsePromotion(data);
  },

  async getByCode(code: string): Promise<Promotion | null> {
    const promoId = await redis.get(KEYS.promotionByCode(code.toUpperCase()));
    if (!promoId) return null;
    return this.getById(promoId);
  },

  async getAll(): Promise<Promotion[]> {
    const ids = await redis.smembers(KEYS.promotionList);
    const promotions: Promotion[] = [];

    for (const id of ids) {
      const promo = await this.getById(id);
      if (promo) promotions.push(promo);
    }

    return promotions;
  },

  async incrementUsage(id: string): Promise<void> {
    await redis.hincrby(KEYS.promotion(id), 'usageCount', 1);
  },

  async delete(id: string): Promise<void> {
    const promo = await this.getById(id);
    if (!promo) return;

    const pipeline = redis.pipeline();
    pipeline.del(KEYS.promotion(id));
    pipeline.del(KEYS.promotionByCode(promo.code.toUpperCase()));
    pipeline.srem(KEYS.promotionList, id);
    await pipeline.exec();
  },
};

// ===========================================
// SUPPORT TICKET STORE
// ===========================================

export const ticketStore = {
  async save(ticket: SupportTicket): Promise<void> {
    const key = KEYS.ticket(ticket.id);
    const data = {
      ...ticket,
      createdAt: ticket.createdAt.toISOString(),
      updatedAt: ticket.updatedAt.toISOString(),
    };

    const pipeline = redis.pipeline();
    pipeline.hset(key, data as any);
    pipeline.zadd(KEYS.ticketList, Date.now(), ticket.id);
    await pipeline.exec();
  },

  async getById(id: string): Promise<SupportTicket | null> {
    const data = await redis.hgetall(KEYS.ticket(id));
    if (!data || Object.keys(data).length === 0) return null;
    return parseTicket(data);
  },

  async getAll(limit = 50): Promise<SupportTicket[]> {
    const ids = await redis.zrevrange(KEYS.ticketList, 0, limit - 1);
    const tickets: SupportTicket[] = [];

    for (const id of ids) {
      const ticket = await this.getById(id);
      if (ticket) tickets.push(ticket);
    }

    return tickets;
  },

  async addMessage(message: TicketMessage): Promise<void> {
    await redis.rpush(
      KEYS.ticketMessages(message.ticketId),
      JSON.stringify({
        ...message,
        createdAt: message.createdAt.toISOString(),
      })
    );
  },

  async getMessages(ticketId: string): Promise<TicketMessage[]> {
    const messages = await redis.lrange(KEYS.ticketMessages(ticketId), 0, -1);
    return messages.map((m) => {
      const parsed = JSON.parse(m);
      return { ...parsed, createdAt: new Date(parsed.createdAt) };
    });
  },
};

// ===========================================
// AUDIT LOG STORE
// ===========================================

export const auditStore = {
  async log(log: AuditLog): Promise<void> {
    const key = KEYS.auditLog(log.id);
    const data = {
      ...log,
      details: log.details ? JSON.stringify(log.details) : undefined,
      createdAt: log.createdAt.toISOString(),
    };

    const pipeline = redis.pipeline();
    pipeline.hset(key, data as any);
    pipeline.zadd(KEYS.auditList, Date.now(), log.id);
    // Keep only last 10000 logs
    pipeline.zremrangebyrank(KEYS.auditList, 0, -10001);
    await pipeline.exec();
  },

  async getById(id: string): Promise<AuditLog | null> {
    const data = await redis.hgetall(KEYS.auditLog(id));
    if (!data || Object.keys(data).length === 0) return null;
    return parseAuditLog(data);
  },

  async getRecent(limit = 100): Promise<AuditLog[]> {
    const ids = await redis.zrevrange(KEYS.auditList, 0, limit - 1);
    const logs: AuditLog[] = [];

    for (const id of ids) {
      const log = await this.getById(id);
      if (log) logs.push(log);
    }

    return logs;
  },
};

// ===========================================
// STATS STORE
// ===========================================

export const statsStore = {
  async set(key: string, value: number, ttl?: number): Promise<void> {
    if (ttl) {
      await redis.setex(KEYS.stats(key), ttl, value.toString());
    } else {
      await redis.set(KEYS.stats(key), value.toString());
    }
  },

  async get(key: string): Promise<number> {
    const value = await redis.get(KEYS.stats(key));
    return value ? parseFloat(value) : 0;
  },

  async increment(key: string, amount = 1): Promise<number> {
    return redis.incrby(KEYS.stats(key), amount);
  },
};

// ===========================================
// PARSE FUNCTIONS
// ===========================================

function parseAdmin(data: Record<string, string>): AdminUser {
  return {
    id: data.id,
    email: data.email,
    name: data.name,
    role: data.role as AdminRole,
    permissions: JSON.parse(data.permissions || '[]'),
    isActive: data.isActive === 'true',
    lastLoginAt: data.lastLoginAt ? new Date(data.lastLoginAt) : undefined,
    createdAt: new Date(data.createdAt),
    updatedAt: new Date(data.updatedAt),
  };
}

function parsePromotion(data: Record<string, string>): Promotion {
  return {
    id: data.id,
    name: data.name,
    code: data.code,
    type: data.type as any,
    value: parseFloat(data.value),
    minOrderAmount: data.minOrderAmount ? parseFloat(data.minOrderAmount) : undefined,
    maxDiscount: data.maxDiscount ? parseFloat(data.maxDiscount) : undefined,
    usageLimit: data.usageLimit ? parseInt(data.usageLimit, 10) : undefined,
    usageCount: parseInt(data.usageCount || '0', 10),
    userLimit: parseInt(data.userLimit || '1', 10),
    startDate: new Date(data.startDate),
    endDate: new Date(data.endDate),
    isActive: data.isActive === 'true',
    targetAudience: data.targetAudience as any,
    createdAt: new Date(data.createdAt),
  };
}

function parseTicket(data: Record<string, string>): SupportTicket {
  return {
    id: data.id,
    userId: data.userId,
    userName: data.userName,
    userType: data.userType as any,
    subject: data.subject,
    status: data.status as any,
    priority: data.priority as any,
    category: data.category,
    rideId: data.rideId,
    assignedTo: data.assignedTo,
    createdAt: new Date(data.createdAt),
    updatedAt: new Date(data.updatedAt),
  };
}

function parseAuditLog(data: Record<string, string>): AuditLog {
  return {
    id: data.id,
    adminId: data.adminId,
    adminName: data.adminName,
    action: data.action,
    resource: data.resource,
    resourceId: data.resourceId,
    details: data.details ? JSON.parse(data.details) : undefined,
    ipAddress: data.ipAddress,
    userAgent: data.userAgent,
    createdAt: new Date(data.createdAt),
  };
}
