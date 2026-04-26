import { AdminRole, AdminPermission } from '../types/index';

// ===========================================
// ROLE PERMISSIONS MAPPING
// ===========================================

export const ROLE_PERMISSIONS: Record<AdminRole, AdminPermission[]> = {
  [AdminRole.SUPER_ADMIN]: Object.values(AdminPermission),

  [AdminRole.ADMIN]: [
    AdminPermission.VIEW_USERS,
    AdminPermission.EDIT_USERS,
    AdminPermission.BAN_USERS,
    AdminPermission.VIEW_DRIVERS,
    AdminPermission.APPROVE_DRIVERS,
    AdminPermission.SUSPEND_DRIVERS,
    AdminPermission.VIEW_RIDES,
    AdminPermission.CANCEL_RIDES,
    AdminPermission.REFUND_RIDES,
    AdminPermission.VIEW_PAYMENTS,
    AdminPermission.PROCESS_REFUNDS,
    AdminPermission.VIEW_REPORTS,
    AdminPermission.VIEW_ANALYTICS,
    AdminPermission.MANAGE_PROMOTIONS,
    AdminPermission.VIEW_LOGS,
  ],

  [AdminRole.SUPPORT]: [
    AdminPermission.VIEW_USERS,
    AdminPermission.VIEW_DRIVERS,
    AdminPermission.VIEW_RIDES,
    AdminPermission.CANCEL_RIDES,
    AdminPermission.REFUND_RIDES,
    AdminPermission.VIEW_PAYMENTS,
    AdminPermission.PROCESS_REFUNDS,
  ],

  [AdminRole.ANALYST]: [
    AdminPermission.VIEW_USERS,
    AdminPermission.VIEW_DRIVERS,
    AdminPermission.VIEW_RIDES,
    AdminPermission.VIEW_PAYMENTS,
    AdminPermission.VIEW_REPORTS,
    AdminPermission.EXPORT_DATA,
    AdminPermission.VIEW_ANALYTICS,
  ],

  [AdminRole.MARKETING]: [
    AdminPermission.VIEW_USERS,
    AdminPermission.VIEW_ANALYTICS,
    AdminPermission.MANAGE_PROMOTIONS,
    AdminPermission.VIEW_REPORTS,
    AdminPermission.EXPORT_DATA,
  ],
};

// ===========================================
// PERMISSION CHECK HELPERS
// ===========================================

export function hasPermission(
  userPermissions: AdminPermission[],
  requiredPermission: AdminPermission
): boolean {
  return userPermissions.includes(requiredPermission);
}

export function hasAnyPermission(
  userPermissions: AdminPermission[],
  requiredPermissions: AdminPermission[]
): boolean {
  return requiredPermissions.some((p) => userPermissions.includes(p));
}

export function hasAllPermissions(
  userPermissions: AdminPermission[],
  requiredPermissions: AdminPermission[]
): boolean {
  return requiredPermissions.every((p) => userPermissions.includes(p));
}

export function getPermissionsForRole(role: AdminRole): AdminPermission[] {
  return ROLE_PERMISSIONS[role] || [];
}
