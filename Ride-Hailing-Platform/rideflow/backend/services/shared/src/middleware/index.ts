/**
 * Middleware Index
 * Exports all middleware modules
 */

export {
  createCompressionMiddleware,
  compressionMetrics,
  brotliCompression,
  adaptiveCompression
} from "./compression";

export {
  parsePaginationParams,
  offsetPagination,
  cursorPagination,
  encodeCursor,
  decodeCursor,
  paginationMiddleware,
  KeysetPagination,
  PrismaPagination,
  paginationMetrics
} from "./pagination";

export {
  parseFields,
  filterFields,
  fieldSelectionMiddleware,
  PrismaFieldSelector,
  excludeSensitiveFields,
  responseSizeLimiter
} from "./fieldSelection";

export {
  createInternalAuthMiddleware,
  internalAuthMiddleware,
  optionalInternalAuth,
  adminOrInternalAuth
} from "./internalAuth";

export {
  tenantContextMiddleware,
  tenantExemptPaths,
  type TenantContext
} from "./tenant";

export {
  requireRole,
  requirePermission,
  requireTenantAccess,
  type Role,
  type Permission,
  type RbacUser
} from "./rbac";

export {
  apiKeyAuthMiddleware,
  requireScope,
  type ApiKeyContext
} from "./apiKey";
