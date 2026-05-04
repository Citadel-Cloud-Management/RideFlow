export { DatabaseConnectionManager } from "./connectionManager";
export { readReplicaExtension } from "./prismaReadReplica";

// Base Repository Pattern
export {
  BaseRepository,
  NotFoundError,
  ConflictError,
  InternalError,
} from "./baseRepository";
export type {
  QueryFilter,
  PaginatedResult,
  RepositoryError,
} from "./baseRepository";

// Query Optimization
export { queryOptimizer, QueryOptimizer } from "./queryOptimizer";
export { indexRecommendationEngine, IndexRecommendationEngine } from "./indexRecommendations";
export { slowQueryLogger, SlowQueryLogger } from "./slowQueryLogger";
export { queryCache, QueryCache } from "./queryCache";

// N+1 Query Prevention
export { n1QueryDetector, N1QueryDetector } from "./n1QueryDetector";
export {
  createDataLoader,
  DataLoaderRegistry,
  PrismaDataLoaders,
  createDataLoaderContext,
  dataLoaderMiddleware
} from "./dataLoader";
export {
  queryComplexityAnalyzer,
  graphqlComplexityLimiter,
  QueryComplexityAnalyzer,
  GraphQLComplexityLimiter
} from "./queryComplexity";

// Connection Pooling
export {
  getPoolConfig,
  getServicePoolRecommendations,
  calculateOptimalPoolSize,
  generatePgBouncerConfig,
  getPrismaConnectionUrl,
  ConnectionPoolMonitor,
  exportPoolConfigAsEnv
} from "./poolConfig";

// Row-Level Security (RLS) and Tenant Context
// Security Finding: DATA-001
export {
  tenantContextMiddleware,
  requireTenantContext,
  withTenantContext,
  withSystemMode,
  withTenantTransaction,
  getCurrentTenantContext,
  getCurrentTenantId,
  isSystemUser,
  TenantAwarePool,
  createTenantAwarePrismaClient,
  runWithTenantContext,
  tenantContextStorage,
  isValidTenantId,
  sanitizeTenantId,
  createTestTenantContext,
  logTenantContext,
  createTenantAwareLogger
} from "./tenantContext";

// RLS Verification and Testing
export {
  isRLSEnabled,
  getTablePolicies,
  hasTenantIdColumn,
  isTenantIdIndexed,
  getTableRLSStatus,
  verifyRLSConfiguration,
  testTenantIsolation,
  generateRLSReport,
  verifyTenantContextFunctions
} from "./rlsVerification";

// Tenant-Scoped Prisma Client (RLS via SET LOCAL)
export {
  withTenantContext as withTenantPrismaContext,
  withSystemContext,
  createTenantPrismaClient,
  verifyTenantContext as verifyTenantPrismaContext
} from "./tenantPrisma";

// RLS Express Middleware
export {
  createRlsMiddleware,
  skipRlsForPaths
} from "./rlsMiddleware";

// Types
export type { PoolConfig, ServicePoolRecommendation } from "./poolConfig";
export type { TenantContext } from "./tenantContext";
export type {
  RLSStatus,
  PolicyInfo,
  RLSVerificationResult,
  TenantIsolationTestResult
} from "./rlsVerification";
