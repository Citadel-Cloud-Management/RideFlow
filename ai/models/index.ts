// ---------------------------------------------------------------------------
// RideFlow AI — Model Catalog, Router, and Engine Management
// ---------------------------------------------------------------------------

// Model Registry — loads catalog.yaml, provides model lookup and filtering
export { ModelRegistry } from './model-registry.js';
export type {
  ModelEntry,
  ModelFilter,
  ModelTier,
  ModelCapability,
  ModelPricing,
  LatencyClass,
  ProviderConfig,
  CostEstimate,
} from './model-registry.js';

// Enhanced Model Router — tier-based routing with fallback chains and circuit breakers
export { EnhancedModelRouter } from './router.js';
export type {
  TierConfig,
  TaskRoute,
  TenantPlan,
  TenantPlanTier,
  RoutingRequest,
  RoutingDecision,
  CircuitBreakerState,
  UsageRecord,
} from './router.js';

// Engine Manager — switch between paid/free/local engines
export { EngineManager } from '../engines/engine-manager.js';
export type {
  EngineType,
  EngineConfig,
  ProviderCredential,
  EngineHealthStatus,
} from '../engines/engine-manager.js';
