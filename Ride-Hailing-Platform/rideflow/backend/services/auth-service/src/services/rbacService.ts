/**
 * RBAC Service
 * Role-Based Access Control with tenant-scoped permissions
 */

import { v4 as uuidv4 } from 'uuid';
import { postgresClient } from '../database/postgres';
import { getRedis } from '../database/redis';
import { logger } from '../config/logger';
import {
  NotFoundError,
  ConflictError,
  AuthorizationError,
} from '../middleware/errorHandler';

// --- Types ---

export enum RbacRole {
  SUPER_ADMIN = 'SUPER_ADMIN',
  ADMIN = 'ADMIN',
  USER = 'USER',
  GUEST = 'GUEST',
}

export interface Permission {
  readonly id: string;
  readonly resource: string;
  readonly action: string;
  readonly description: string;
}

export interface RolePermission {
  readonly id: string;
  readonly role: RbacRole;
  readonly permissionId: string;
  readonly tenantId: string;
  readonly createdAt: Date;
}

export interface UserRoleAssignment {
  readonly id: string;
  readonly userId: string;
  readonly tenantId: string;
  readonly role: RbacRole;
  readonly assignedBy: string;
  readonly createdAt: Date;
}

// --- Constants ---

const CACHE_TTL_SECONDS = 600; // 10 minutes
const CACHE_PREFIX = 'rbac';

// --- Service ---

class RbacService {
  /**
   * Get effective permissions for a user within a tenant.
   * Checks Redis cache first, falls back to PostgreSQL.
   */
  async getUserPermissions(userId: string, tenantId: string): Promise<ReadonlyArray<Permission>> {
    const cacheKey = `${CACHE_PREFIX}:perms:${tenantId}:${userId}`;

    try {
      const cached = await getRedis().get(cacheKey);
      if (cached) {
        return JSON.parse(cached) as ReadonlyArray<Permission>;
      }
    } catch (error) {
      logger.warn('Redis cache read failed for RBAC permissions', { userId, tenantId, error });
    }

    const result = await postgresClient.query(
      `SELECT DISTINCT p.id, p.resource, p.action, p.description
       FROM permissions p
       INNER JOIN role_permissions rp ON rp.permission_id = p.id
       INNER JOIN user_roles ur ON ur.role = rp.role AND ur.tenant_id = rp.tenant_id
       WHERE ur.user_id = $1 AND ur.tenant_id = $2`,
      [userId, tenantId]
    );

    const permissions: ReadonlyArray<Permission> = result.rows.map((row) => ({
      id: row.id,
      resource: row.resource,
      action: row.action,
      description: row.description,
    }));

    try {
      await getRedis().setex(cacheKey, CACHE_TTL_SECONDS, JSON.stringify(permissions));
    } catch (error) {
      logger.warn('Redis cache write failed for RBAC permissions', { userId, tenantId, error });
    }

    return permissions;
  }

  /**
   * Check whether a user has a specific permission in their tenant context.
   */
  async checkPermission(userId: string, tenantId: string, resource: string, action: string): Promise<boolean> {
    const permissions = await this.getUserPermissions(userId, tenantId);
    return permissions.some((p) => p.resource === resource && p.action === action);
  }

  /**
   * Assign a role to a user within a tenant.
   * Prevents duplicate assignments.
   */
  async assignRole(
    userId: string,
    tenantId: string,
    role: RbacRole,
    assignedBy: string
  ): Promise<UserRoleAssignment> {
    // Verify user exists
    const userResult = await postgresClient.query(
      'SELECT id FROM users WHERE id = $1',
      [userId]
    );
    if (userResult.rows.length === 0) {
      throw new NotFoundError(`User ${userId} not found`);
    }

    // Verify tenant exists and is active
    const tenantResult = await postgresClient.query(
      'SELECT id FROM tenants WHERE id = $1 AND status = $2',
      [tenantId, 'active']
    );
    if (tenantResult.rows.length === 0) {
      throw new NotFoundError(`Active tenant ${tenantId} not found`);
    }

    // Check for duplicate assignment
    const existing = await postgresClient.query(
      'SELECT id FROM user_roles WHERE user_id = $1 AND tenant_id = $2 AND role = $3',
      [userId, tenantId, role]
    );
    if (existing.rows.length > 0) {
      throw new ConflictError(`User already has role ${role} in this tenant`);
    }

    const id = uuidv4();
    const result = await postgresClient.query(
      `INSERT INTO user_roles (id, user_id, tenant_id, role, assigned_by)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING id, user_id, tenant_id, role, assigned_by, created_at`,
      [id, userId, tenantId, role, assignedBy]
    );

    const row = result.rows[0];
    const assignment: UserRoleAssignment = {
      id: row.id,
      userId: row.user_id,
      tenantId: row.tenant_id,
      role: row.role,
      assignedBy: row.assigned_by,
      createdAt: row.created_at,
    };

    await this.invalidateUserPermissionCache(userId, tenantId);

    logger.info('Role assigned', { userId, tenantId, role, assignedBy });
    return assignment;
  }

  /**
   * Revoke a role from a user within a tenant.
   */
  async revokeRole(userId: string, tenantId: string, role: RbacRole): Promise<void> {
    const result = await postgresClient.query(
      'DELETE FROM user_roles WHERE user_id = $1 AND tenant_id = $2 AND role = $3 RETURNING id',
      [userId, tenantId, role]
    );

    if (result.rows.length === 0) {
      throw new NotFoundError('Role assignment not found');
    }

    await this.invalidateUserPermissionCache(userId, tenantId);

    logger.info('Role revoked', { userId, tenantId, role });
  }

  /**
   * Get the user's role within a specific tenant.
   */
  async getUserRole(userId: string, tenantId: string): Promise<RbacRole | null> {
    const cacheKey = `${CACHE_PREFIX}:role:${tenantId}:${userId}`;

    try {
      const cached = await getRedis().get(cacheKey);
      if (cached) {
        return cached as RbacRole;
      }
    } catch (error) {
      logger.warn('Redis cache read failed for user role', { userId, tenantId, error });
    }

    const result = await postgresClient.query(
      `SELECT role FROM user_roles WHERE user_id = $1 AND tenant_id = $2
       ORDER BY CASE role
         WHEN 'SUPER_ADMIN' THEN 1
         WHEN 'ADMIN' THEN 2
         WHEN 'USER' THEN 3
         WHEN 'GUEST' THEN 4
       END
       LIMIT 1`,
      [userId, tenantId]
    );

    if (result.rows.length === 0) {
      return null;
    }

    const role = result.rows[0].role as RbacRole;

    try {
      await getRedis().setex(cacheKey, CACHE_TTL_SECONDS, role);
    } catch (error) {
      logger.warn('Redis cache write failed for user role', { userId, tenantId, error });
    }

    return role;
  }

  /**
   * List all available roles.
   */
  listRoles(): ReadonlyArray<{ readonly role: RbacRole; readonly description: string }> {
    return [
      { role: RbacRole.SUPER_ADMIN, description: 'Full platform access across all tenants' },
      { role: RbacRole.ADMIN, description: 'Full access within a tenant' },
      { role: RbacRole.USER, description: 'Standard user access within a tenant' },
      { role: RbacRole.GUEST, description: 'Read-only access within a tenant' },
    ] as const;
  }

  /**
   * List all defined permissions.
   */
  async listPermissions(): Promise<ReadonlyArray<Permission>> {
    const result = await postgresClient.query(
      'SELECT id, resource, action, description FROM permissions ORDER BY resource, action'
    );

    return result.rows.map((row) => ({
      id: row.id,
      resource: row.resource,
      action: row.action,
      description: row.description,
    }));
  }

  /**
   * Assign default USER role when a new user is created within a tenant.
   */
  async assignDefaultUserRole(userId: string, tenantId: string): Promise<void> {
    await this.assignRole(userId, tenantId, RbacRole.USER, 'system');
  }

  /**
   * Assign ADMIN role to the creator of a new tenant.
   */
  async assignTenantCreatorRole(userId: string, tenantId: string): Promise<void> {
    await this.assignRole(userId, tenantId, RbacRole.ADMIN, 'system');
  }

  /**
   * Require that a user has ADMIN or SUPER_ADMIN role in the tenant.
   * Throws AuthorizationError if not.
   */
  async requireAdminRole(userId: string, tenantId: string): Promise<void> {
    const role = await this.getUserRole(userId, tenantId);
    if (role !== RbacRole.ADMIN && role !== RbacRole.SUPER_ADMIN) {
      throw new AuthorizationError('Admin role required for this action');
    }
  }

  /**
   * Invalidate cached permissions and role for a user in a tenant.
   */
  private async invalidateUserPermissionCache(userId: string, tenantId: string): Promise<void> {
    const keys = [
      `${CACHE_PREFIX}:perms:${tenantId}:${userId}`,
      `${CACHE_PREFIX}:role:${tenantId}:${userId}`,
    ];

    try {
      await getRedis().del(...keys);
    } catch (error) {
      logger.warn('Redis cache invalidation failed', { userId, tenantId, error });
    }
  }
}

export const rbacService = new RbacService();
export default rbacService;
