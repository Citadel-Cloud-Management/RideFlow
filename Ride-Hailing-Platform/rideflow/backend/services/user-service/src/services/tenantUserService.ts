/**
 * Tenant User Service
 * Manages users within a tenant context: listing, inviting, removing,
 * role updates, and membership queries. All operations are scoped by tenantId.
 */

import { prisma } from '../database/prisma';
import { getRedisClient } from '../services/cacheService';
import { logger } from '../utils/logger';
import { withTenantScope } from '../middleware/tenantScope';
import { AppError } from '../middleware/errorHandler';

// ===========================================
// TYPE DEFINITIONS
// ===========================================

export interface TenantMembership {
  readonly id: string;
  readonly userId: string;
  readonly tenantId: string;
  readonly role: TenantRole;
  readonly invitedBy: string | null;
  readonly invitedEmail: string | null;
  readonly status: MembershipStatus;
  readonly joinedAt: Date | null;
  readonly createdAt: Date;
  readonly updatedAt: Date;
}

export type TenantRole = 'owner' | 'admin' | 'member' | 'viewer';
export type MembershipStatus = 'active' | 'invited' | 'removed';

export interface TenantUserListResult {
  readonly users: ReadonlyArray<TenantMembershipWithUser>;
  readonly total: number;
  readonly page: number;
  readonly limit: number;
}

export interface TenantMembershipWithUser {
  readonly id: string;
  readonly userId: string;
  readonly tenantId: string;
  readonly role: TenantRole;
  readonly status: MembershipStatus;
  readonly joinedAt: Date | null;
  readonly user: {
    readonly id: string;
    readonly email: string;
    readonly firstName: string;
    readonly lastName: string;
    readonly profilePhotoUrl: string | null;
  };
}

export interface InviteUserInput {
  readonly email: string;
  readonly role?: TenantRole;
}

// ===========================================
// CACHE KEY HELPERS
// ===========================================

const CACHE_TTL_SECONDS = 300; // 5 minutes

const tenantCacheKeys = {
  userList: (tenantId: string, page: number, limit: number) =>
    `tenant:${tenantId}:users:p${page}:l${limit}`,
  membership: (tenantId: string, userId: string) =>
    `tenant:${tenantId}:membership:${userId}`,
};

async function getCached<T>(key: string): Promise<T | null> {
  try {
    const client = getRedisClient();
    const cached = await client.get(key);
    if (cached) {
      logger.debug(`Cache hit: ${key}`);
      return JSON.parse(cached) as T;
    }
    return null;
  } catch (error) {
    logger.warn('Tenant cache get error', { key, error });
    return null;
  }
}

async function setCache(key: string, data: unknown): Promise<void> {
  try {
    const client = getRedisClient();
    await client.setEx(key, CACHE_TTL_SECONDS, JSON.stringify(data));
  } catch (error) {
    logger.warn('Tenant cache set error', { key, error });
  }
}

async function invalidateTenantCaches(tenantId: string): Promise<void> {
  try {
    const client = getRedisClient();
    // Use SCAN to find and delete all keys for this tenant
    const pattern = `tenant:${tenantId}:*`;
    let cursor = 0;
    do {
      const result = await client.scan(cursor, { MATCH: pattern, COUNT: 100 });
      cursor = result.cursor;
      if (result.keys.length > 0) {
        await client.del(result.keys);
      }
    } while (cursor !== 0);
    logger.debug(`Invalidated caches for tenant ${tenantId}`);
  } catch (error) {
    logger.warn('Tenant cache invalidation error', { tenantId, error });
  }
}

// ===========================================
// TENANT USER SERVICE CLASS
// ===========================================

class TenantUserService {
  /**
   * List users within a tenant with pagination.
   */
  async listUsers(
    tenantId: string,
    options: { page?: number; limit?: number; status?: MembershipStatus }
  ): Promise<TenantUserListResult> {
    const page = options.page ?? 1;
    const limit = Math.min(options.limit ?? 20, 100);
    const status = options.status ?? 'active';

    // Check cache
    const cacheKey = tenantCacheKeys.userList(tenantId, page, limit);
    const cached = await getCached<TenantUserListResult>(cacheKey);
    if (cached) {
      return cached;
    }

    const where = withTenantScope(tenantId, { status });

    const [memberships, total] = await Promise.all([
      prisma.tenantMembership.findMany({
        where,
        skip: (page - 1) * limit,
        take: limit,
        orderBy: { createdAt: 'desc' },
        include: {
          user: {
            select: {
              id: true,
              email: true,
              firstName: true,
              lastName: true,
              profilePhotoUrl: true,
            },
          },
        },
      }),
      prisma.tenantMembership.count({ where }),
    ]);

    const result: TenantUserListResult = {
      users: memberships as unknown as ReadonlyArray<TenantMembershipWithUser>,
      total,
      page,
      limit,
    };

    await setCache(cacheKey, result);
    return result;
  }

  /**
   * Invite a new user to a tenant.
   * Creates a membership with status 'invited'. If the user already exists
   * in the system, links directly; otherwise stores the email for later.
   */
  async inviteUser(
    tenantId: string,
    input: InviteUserInput,
    invitedByUserId: string
  ): Promise<TenantMembership> {
    logger.info('Inviting user to tenant', { tenantId, email: input.email, invitedBy: invitedByUserId });

    const role: TenantRole = input.role ?? 'member';

    // Check if user already has an active or invited membership
    const existingUser = await prisma.user.findFirst({
      where: { email: input.email, deletedAt: null },
      select: { id: true },
    });

    if (existingUser) {
      const existingMembership = await prisma.tenantMembership.findFirst({
        where: withTenantScope(tenantId, {
          userId: existingUser.id,
          status: { in: ['active', 'invited'] },
        }),
      });

      if (existingMembership) {
        throw new AppError(409, 'User is already a member or has a pending invitation');
      }
    }

    const membership = await prisma.tenantMembership.create({
      data: {
        tenantId,
        userId: existingUser?.id ?? null,
        invitedEmail: input.email,
        role,
        status: 'invited',
        invitedBy: invitedByUserId,
      },
    });

    await invalidateTenantCaches(tenantId);

    // TODO(RF-TBD): Publish event to notification-service for invite email
    logger.info('User invited to tenant', {
      tenantId,
      membershipId: membership.id,
      email: input.email,
    });

    return membership as unknown as TenantMembership;
  }

  /**
   * Remove a user from a tenant (soft removal by setting status to 'removed').
   */
  async removeUser(tenantId: string, userId: string): Promise<void> {
    logger.info('Removing user from tenant', { tenantId, userId });

    const membership = await prisma.tenantMembership.findFirst({
      where: withTenantScope(tenantId, { userId, status: 'active' }),
    });

    if (!membership) {
      throw new AppError(404, 'User is not an active member of this tenant');
    }

    if (membership.role === 'owner') {
      throw new AppError(422, 'Cannot remove the tenant owner. Transfer ownership first.');
    }

    await prisma.tenantMembership.update({
      where: { id: membership.id },
      data: { status: 'removed' },
    });

    await invalidateTenantCaches(tenantId);

    logger.info('User removed from tenant', { tenantId, userId, membershipId: membership.id });
  }

  /**
   * Update a user's role within a tenant.
   */
  async updateUserRole(
    tenantId: string,
    userId: string,
    newRole: TenantRole
  ): Promise<TenantMembership> {
    logger.info('Updating user role in tenant', { tenantId, userId, newRole });

    const membership = await prisma.tenantMembership.findFirst({
      where: withTenantScope(tenantId, { userId, status: 'active' }),
    });

    if (!membership) {
      throw new AppError(404, 'User is not an active member of this tenant');
    }

    if (membership.role === 'owner' && newRole !== 'owner') {
      throw new AppError(422, 'Cannot demote the tenant owner. Transfer ownership first.');
    }

    const updated = await prisma.tenantMembership.update({
      where: { id: membership.id },
      data: { role: newRole },
    });

    await invalidateTenantCaches(tenantId);

    logger.info('User role updated', { tenantId, userId, oldRole: membership.role, newRole });

    return updated as unknown as TenantMembership;
  }

  /**
   * Get a user's membership details within a tenant, including user profile data.
   */
  async getUserMembership(
    tenantId: string,
    userId: string
  ): Promise<TenantMembershipWithUser> {
    const cacheKey = tenantCacheKeys.membership(tenantId, userId);
    const cached = await getCached<TenantMembershipWithUser>(cacheKey);
    if (cached) {
      return cached;
    }

    const membership = await prisma.tenantMembership.findFirst({
      where: withTenantScope(tenantId, {
        userId,
        status: { in: ['active', 'invited'] },
      }),
      include: {
        user: {
          select: {
            id: true,
            email: true,
            firstName: true,
            lastName: true,
            profilePhotoUrl: true,
          },
        },
      },
    });

    if (!membership) {
      throw new AppError(404, 'User membership not found in this tenant');
    }

    const result = membership as unknown as TenantMembershipWithUser;
    await setCache(cacheKey, result);
    return result;
  }
}

export const tenantUserService = new TenantUserService();
export default tenantUserService;
