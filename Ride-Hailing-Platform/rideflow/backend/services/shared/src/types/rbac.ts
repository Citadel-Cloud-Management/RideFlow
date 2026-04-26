/**
 * Shared RBAC Types
 *
 * Canonical type definitions for Role-Based Access Control used across
 * all services via the shared RBAC middleware.
 *
 * These types mirror the middleware definitions in shared/src/middleware/rbac.ts
 * and should be kept in sync.
 */

// --- Role ---

export const ROLES = ['SUPER_ADMIN', 'ADMIN', 'USER', 'GUEST'] as const;
export type Role = typeof ROLES[number];

export const ROLE_HIERARCHY: Readonly<Record<Role, number>> = {
  SUPER_ADMIN: 100,
  ADMIN: 50,
  USER: 20,
  GUEST: 10,
};

// --- Permission ---

export interface Permission {
  readonly resource: string;
  readonly actions: readonly string[];
}

// --- Role-Permission Mapping ---

export interface RolePermission {
  readonly role: Role;
  readonly permissions: readonly Permission[];
}

// --- RBAC User (attached to request by middleware) ---

export interface RbacUser {
  readonly userId: string;
  readonly role: Role;
  readonly tenantId?: string;
  readonly permissions?: readonly Permission[];
}

// --- User Role Assignment (for persistence/admin) ---

export interface UserRoleAssignment {
  readonly id: string;
  readonly userId: string;
  readonly tenantId: string;
  readonly role: Role;
  readonly assignedBy: string;
  readonly assignedAt: Date;
  readonly revokedAt: Date | null;
}
