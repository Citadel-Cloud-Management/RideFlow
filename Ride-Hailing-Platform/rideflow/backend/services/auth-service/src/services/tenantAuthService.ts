/**
 * Tenant Auth Service
 * Handles tenant-scoped authentication and token generation
 */

import { v4 as uuidv4 } from 'uuid';
import jwt from 'jsonwebtoken';
import { postgresClient } from '../database/postgres';
import { sessionOps } from '../database/redis';
import { rbacService, RbacRole } from './rbacService';
import { config } from '../config';
import { logger } from '../config/logger';
import {
  AuthenticationError,
  AuthorizationError,
  NotFoundError,
} from '../middleware/errorHandler';

// --- Types ---

export interface TenantTokenClaims {
  readonly userId: string;
  readonly sessionId: string;
  readonly role: RbacRole;
  readonly tenantId: string;
  readonly tenantPlan: string;
  readonly permissions: ReadonlyArray<string>;
}

export interface TenantTokenPair {
  readonly accessToken: string;
  readonly refreshToken: string;
  readonly expiresIn: number;
  readonly tenantId: string;
}

interface TenantRow {
  readonly id: string;
  readonly name: string;
  readonly slug: string;
  readonly plan: string;
  readonly status: string;
}

interface TenantMembership {
  readonly tenantId: string;
  readonly tenantName: string;
  readonly tenantSlug: string;
  readonly tenantPlan: string;
  readonly role: RbacRole;
}

// --- Service ---

class TenantAuthService {
  /**
   * Validate that a user belongs to the specified tenant and the tenant is active.
   * Returns the tenant row if valid.
   */
  async validateTenantMembership(userId: string, tenantId: string): Promise<TenantRow> {
    const tenantResult = await postgresClient.query(
      'SELECT id, name, slug, plan, status FROM tenants WHERE id = $1',
      [tenantId]
    );

    if (tenantResult.rows.length === 0) {
      throw new NotFoundError(`Tenant ${tenantId} not found`);
    }

    const tenant = tenantResult.rows[0] as TenantRow;

    if (tenant.status !== 'active') {
      throw new AuthorizationError(`Tenant is ${tenant.status}. Access denied.`);
    }

    const memberResult = await postgresClient.query(
      'SELECT id FROM user_roles WHERE user_id = $1 AND tenant_id = $2',
      [userId, tenantId]
    );

    if (memberResult.rows.length === 0) {
      throw new AuthorizationError('User does not belong to this tenant');
    }

    return tenant;
  }

  /**
   * Generate a tenant-scoped JWT token pair.
   * Includes tenantId, tenantPlan, role, and permissions in claims.
   */
  async generateTenantTokens(userId: string, tenantId: string, sessionId?: string): Promise<TenantTokenPair> {
    const tenant = await this.validateTenantMembership(userId, tenantId);

    const role = await rbacService.getUserRole(userId, tenantId);
    if (!role) {
      throw new AuthorizationError('No role assigned in this tenant');
    }

    const permissions = await rbacService.getUserPermissions(userId, tenantId);
    const permissionStrings = permissions.map((p) => `${p.resource}:${p.action}`);

    const resolvedSessionId = sessionId ?? uuidv4();

    const claims: TenantTokenClaims = {
      userId,
      sessionId: resolvedSessionId,
      role,
      tenantId: tenant.id,
      tenantPlan: tenant.plan,
      permissions: permissionStrings,
    };

    const expiresInSeconds = this.parseExpiryToSeconds(config.jwt.accessExpiresIn);

    const accessToken = jwt.sign(
      {
        ...claims,
        type: 'tenant_access',
      },
      config.jwt.accessSecret,
      {
        expiresIn: expiresInSeconds,
        issuer: 'rideflow',
        audience: 'rideflow-api',
      }
    );

    const refreshExpiresInSeconds = this.parseExpiryToSeconds(config.jwt.refreshExpiresIn);

    const refreshToken = jwt.sign(
      {
        userId,
        sessionId: resolvedSessionId,
        tenantId: tenant.id,
        type: 'tenant_refresh',
      },
      config.jwt.refreshSecret,
      {
        expiresIn: refreshExpiresInSeconds,
        issuer: 'rideflow',
        audience: 'rideflow-api',
      }
    );

    // Store session in Redis
    await sessionOps.setSession(userId, resolvedSessionId, {
      tenantId: tenant.id,
      role,
      createdAt: Date.now(),
    }, refreshExpiresInSeconds);

    logger.info('Tenant-scoped tokens generated', { userId, tenantId: tenant.id, role });

    return {
      accessToken,
      refreshToken,
      expiresIn: expiresInSeconds,
      tenantId: tenant.id,
    };
  }

  /**
   * Switch the user's active tenant context.
   * Validates membership in the target tenant, then issues new tokens.
   */
  async switchTenant(userId: string, targetTenantId: string, currentSessionId: string): Promise<TenantTokenPair> {
    logger.info('Tenant switch requested', { userId, targetTenantId });

    // Validate membership in target tenant (throws if invalid)
    await this.validateTenantMembership(userId, targetTenantId);

    // Invalidate the current session
    await sessionOps.deleteSession(userId, currentSessionId);

    // Generate new tokens for the target tenant
    return this.generateTenantTokens(userId, targetTenantId);
  }

  /**
   * List all tenants the user belongs to, along with their role in each.
   */
  async getUserTenants(userId: string): Promise<ReadonlyArray<TenantMembership>> {
    const result = await postgresClient.query(
      `SELECT t.id AS tenant_id, t.name AS tenant_name, t.slug AS tenant_slug,
              t.plan AS tenant_plan, ur.role
       FROM user_roles ur
       INNER JOIN tenants t ON t.id = ur.tenant_id
       WHERE ur.user_id = $1 AND t.status = $2
       ORDER BY t.name`,
      [userId, 'active']
    );

    return result.rows.map((row) => ({
      tenantId: row.tenant_id,
      tenantName: row.tenant_name,
      tenantSlug: row.tenant_slug,
      tenantPlan: row.tenant_plan,
      role: row.role as RbacRole,
    }));
  }

  /**
   * Verify a tenant-scoped access token and return its claims.
   */
  async verifyTenantToken(token: string): Promise<TenantTokenClaims> {
    try {
      const decoded = jwt.verify(token, config.jwt.accessSecret, {
        issuer: 'rideflow',
        audience: 'rideflow-api',
      }) as TenantTokenClaims & { type?: string };

      if (decoded.type !== 'tenant_access') {
        throw new AuthenticationError('Invalid tenant token type');
      }

      return {
        userId: decoded.userId,
        sessionId: decoded.sessionId,
        role: decoded.role,
        tenantId: decoded.tenantId,
        tenantPlan: decoded.tenantPlan,
        permissions: decoded.permissions,
      };
    } catch (error) {
      if (error instanceof AuthenticationError) {
        throw error;
      }
      throw new AuthenticationError('Invalid or expired tenant token');
    }
  }

  /**
   * Parse an expiry string like "15m", "7d" into seconds.
   */
  private parseExpiryToSeconds(expiry: string): number {
    const match = expiry.match(/^(\d+)([smhd])$/);
    if (!match) {
      return 900; // Default 15 minutes
    }

    const value = parseInt(match[1], 10);
    const unit = match[2];

    switch (unit) {
      case 's':
        return value;
      case 'm':
        return value * 60;
      case 'h':
        return value * 60 * 60;
      case 'd':
        return value * 24 * 60 * 60;
      default:
        return 900;
    }
  }
}

export const tenantAuthService = new TenantAuthService();
export default tenantAuthService;
