import { readFileSync } from 'fs';
import { resolve } from 'path';
import pino from 'pino';
import type { ModelEntry, ModelTier } from './model-registry.js';
import { ModelRegistry } from './model-registry.js';

const logger = pino({ name: 'model-router' });

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface TierConfig {
  readonly description: string;
  readonly primary: string;
  readonly fallbackChain: ReadonlyArray<string>;
  readonly maxLatencyMs: number;
  readonly maxCostPerRequestUsd: number;
}

export interface TaskRoute {
  readonly tier: ModelTier;
  readonly reason: string;
}

export interface TenantPlan {
  readonly allowedTiers: ReadonlyArray<ModelTier>;
  readonly maxRequestsPerDay: number;
  readonly maxTokensPerDay: number;
  readonly maxCostPerDayUsd?: number;
  readonly priority: 'low' | 'normal' | 'high' | 'critical';
  readonly forceFreeModels?: boolean;
  readonly allowedModels?: ReadonlyArray<string>;
  readonly preferredProviders?: ReadonlyArray<string>;
}

export type TenantPlanTier = 'free' | 'starter' | 'professional' | 'enterprise';

export interface RoutingRequest {
  readonly taskType?: string;
  readonly tier?: ModelTier;
  readonly tenantPlan?: TenantPlanTier;
  readonly tenantId?: string;
  readonly contextLength?: number;
  readonly maxLatencyMs?: number;
  readonly maxCostUsd?: number;
  readonly requireVision?: boolean;
  readonly requireTools?: boolean;
  readonly requireThinking?: boolean;
  readonly preferredProvider?: string;
}

export interface RoutingDecision {
  readonly modelId: string;
  readonly model: ModelEntry;
  readonly tier: ModelTier;
  readonly reason: string;
  readonly fallbacks: ReadonlyArray<string>;
  readonly estimatedLatencyClass: string;
}

export interface CircuitBreakerState {
  readonly provider: string;
  readonly state: 'closed' | 'open' | 'half_open';
  readonly failureCount: number;
  readonly lastFailureAt: number | null;
  readonly nextAttemptAt: number | null;
}

export interface UsageRecord {
  readonly tenantId: string;
  readonly modelId: string;
  readonly taskType: string;
  readonly inputTokens: number;
  readonly outputTokens: number;
  readonly costUsd: number;
  readonly latencyMs: number;
  readonly timestamp: number;
}

// ---------------------------------------------------------------------------
// Circuit Breaker
// ---------------------------------------------------------------------------

interface MutableCircuitState {
  state: 'closed' | 'open' | 'half_open';
  failureCount: number;
  lastFailureAt: number | null;
  nextAttemptAt: number | null;
  halfOpenCalls: number;
}

const CIRCUIT_DEFAULTS = {
  failureThreshold: 5,
  resetTimeoutMs: 30000,
  halfOpenMaxCalls: 2,
} as const;

class CircuitBreaker {
  private readonly states: Map<string, MutableCircuitState> = new Map();
  private readonly failureThreshold: number;
  private readonly resetTimeoutMs: number;
  private readonly halfOpenMaxCalls: number;

  constructor(config?: {
    readonly failureThreshold?: number;
    readonly resetTimeoutMs?: number;
    readonly halfOpenMaxCalls?: number;
  }) {
    this.failureThreshold = config?.failureThreshold ?? CIRCUIT_DEFAULTS.failureThreshold;
    this.resetTimeoutMs = config?.resetTimeoutMs ?? CIRCUIT_DEFAULTS.resetTimeoutMs;
    this.halfOpenMaxCalls = config?.halfOpenMaxCalls ?? CIRCUIT_DEFAULTS.halfOpenMaxCalls;
  }

  isAvailable(provider: string): boolean {
    const state = this.getState(provider);
    const now = Date.now();

    switch (state.state) {
      case 'closed':
        return true;
      case 'open':
        if (state.nextAttemptAt !== null && now >= state.nextAttemptAt) {
          state.state = 'half_open';
          state.halfOpenCalls = 0;
          return true;
        }
        return false;
      case 'half_open':
        return state.halfOpenCalls < this.halfOpenMaxCalls;
      default:
        return true;
    }
  }

  recordSuccess(provider: string): void {
    const state = this.getState(provider);
    state.failureCount = 0;
    state.state = 'closed';
    state.lastFailureAt = null;
    state.nextAttemptAt = null;
    state.halfOpenCalls = 0;
  }

  recordFailure(provider: string): void {
    const state = this.getState(provider);
    state.failureCount += 1;
    state.lastFailureAt = Date.now();

    if (state.state === 'half_open' || state.failureCount >= this.failureThreshold) {
      state.state = 'open';
      state.nextAttemptAt = Date.now() + this.resetTimeoutMs;
      logger.warn({ provider, failureCount: state.failureCount }, 'Circuit breaker opened');
    }
  }

  getStatus(provider: string): CircuitBreakerState {
    const state = this.getState(provider);
    return {
      provider,
      state: state.state,
      failureCount: state.failureCount,
      lastFailureAt: state.lastFailureAt,
      nextAttemptAt: state.nextAttemptAt,
    };
  }

  getAllStatuses(): ReadonlyArray<CircuitBreakerState> {
    return Array.from(this.states.entries()).map(([provider, state]) => ({
      provider,
      state: state.state,
      failureCount: state.failureCount,
      lastFailureAt: state.lastFailureAt,
      nextAttemptAt: state.nextAttemptAt,
    }));
  }

  private getState(provider: string): MutableCircuitState {
    let state = this.states.get(provider);
    if (!state) {
      state = { state: 'closed', failureCount: 0, lastFailureAt: null, nextAttemptAt: null, halfOpenCalls: 0 };
      this.states.set(provider, state);
    }
    return state;
  }
}

// ---------------------------------------------------------------------------
// Usage Tracker
// ---------------------------------------------------------------------------

class UsageTracker {
  private readonly records: UsageRecord[] = [];
  private readonly dailyTotals: Map<string, { requests: number; tokens: number; costUsd: number }> = new Map();

  record(entry: UsageRecord): void {
    this.records.push(entry);

    const dayKey = `${entry.tenantId}:${new Date(entry.timestamp).toISOString().slice(0, 10)}`;
    const existing = this.dailyTotals.get(dayKey) ?? { requests: 0, tokens: 0, costUsd: 0 };
    this.dailyTotals.set(dayKey, {
      requests: existing.requests + 1,
      tokens: existing.tokens + entry.inputTokens + entry.outputTokens,
      costUsd: existing.costUsd + entry.costUsd,
    });
  }

  getDailyUsage(tenantId: string, date?: string): { requests: number; tokens: number; costUsd: number } {
    const day = date ?? new Date().toISOString().slice(0, 10);
    return this.dailyTotals.get(`${tenantId}:${day}`) ?? { requests: 0, tokens: 0, costUsd: 0 };
  }

  isWithinLimits(tenantId: string, plan: TenantPlan): boolean {
    const usage = this.getDailyUsage(tenantId);
    if (plan.maxRequestsPerDay > 0 && usage.requests >= plan.maxRequestsPerDay) return false;
    if (plan.maxTokensPerDay > 0 && usage.tokens >= plan.maxTokensPerDay) return false;
    if (plan.maxCostPerDayUsd !== undefined && plan.maxCostPerDayUsd > 0 && usage.costUsd >= plan.maxCostPerDayUsd) return false;
    return true;
  }

  getRecentRecords(limit: number = 100): ReadonlyArray<UsageRecord> {
    return this.records.slice(-limit);
  }
}

// ---------------------------------------------------------------------------
// Routing config parser
// ---------------------------------------------------------------------------

interface RawRoutingConfig {
  readonly tiers: Record<string, {
    readonly description: string;
    readonly primary: string;
    readonly fallback_chain: ReadonlyArray<string>;
    readonly max_latency_ms: number;
    readonly max_cost_per_request_usd: number;
  }>;
  readonly task_routing: Record<string, { readonly tier: string; readonly reason: string }>;
  readonly tenant_plans: Record<string, {
    readonly allowed_tiers: ReadonlyArray<string>;
    readonly max_requests_per_day: number;
    readonly max_tokens_per_day: number;
    readonly max_cost_per_day_usd?: number;
    readonly priority: string;
    readonly force_free_models?: boolean;
    readonly allowed_models?: ReadonlyArray<string>;
    readonly preferred_providers?: ReadonlyArray<string>;
  }>;
  readonly circuit_breaker?: {
    readonly failure_threshold?: number;
    readonly reset_timeout_ms?: number;
    readonly half_open_max_calls?: number;
  };
}

function parseRoutingYaml(content: string): RawRoutingConfig {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const yaml = require('yaml') as { parse: (s: string) => unknown };
    return yaml.parse(content) as RawRoutingConfig;
  } catch {
    const matter = require('gray-matter') as { (s: string): { data: unknown } };
    const result = matter(`---\n${content}\n---`);
    return result.data as RawRoutingConfig;
  }
}

// ---------------------------------------------------------------------------
// Enhanced ModelRouter
// ---------------------------------------------------------------------------

export class EnhancedModelRouter {
  private readonly registry: ModelRegistry;
  private readonly tiers: ReadonlyMap<ModelTier, TierConfig>;
  private readonly taskRoutes: ReadonlyMap<string, TaskRoute>;
  private readonly tenantPlans: ReadonlyMap<TenantPlanTier, TenantPlan>;
  private readonly circuitBreaker: CircuitBreaker;
  private readonly usageTracker: UsageTracker;

  private constructor(
    registry: ModelRegistry,
    tiers: ReadonlyMap<ModelTier, TierConfig>,
    taskRoutes: ReadonlyMap<string, TaskRoute>,
    tenantPlans: ReadonlyMap<TenantPlanTier, TenantPlan>,
    circuitBreakerConfig?: {
      readonly failureThreshold?: number;
      readonly resetTimeoutMs?: number;
      readonly halfOpenMaxCalls?: number;
    },
  ) {
    this.registry = registry;
    this.tiers = tiers;
    this.taskRoutes = taskRoutes;
    this.tenantPlans = tenantPlans;
    this.circuitBreaker = new CircuitBreaker(circuitBreakerConfig);
    this.usageTracker = new UsageTracker();
  }

  /**
   * Create router from YAML file and model registry.
   */
  static fromFile(registry: ModelRegistry, routingPath?: string): EnhancedModelRouter {
    const filePath = routingPath ?? resolve(__dirname, 'routing.yaml');
    const content = readFileSync(filePath, 'utf-8');
    return EnhancedModelRouter.fromYaml(registry, content);
  }

  /**
   * Create router from raw YAML string.
   */
  static fromYaml(registry: ModelRegistry, yamlContent: string): EnhancedModelRouter {
    const raw = parseRoutingYaml(yamlContent);

    const tiers = new Map<ModelTier, TierConfig>();
    for (const [id, t] of Object.entries(raw.tiers)) {
      tiers.set(id as ModelTier, {
        description: t.description,
        primary: t.primary,
        fallbackChain: t.fallback_chain,
        maxLatencyMs: t.max_latency_ms,
        maxCostPerRequestUsd: t.max_cost_per_request_usd,
      });
    }

    const taskRoutes = new Map<string, TaskRoute>();
    for (const [id, r] of Object.entries(raw.task_routing)) {
      taskRoutes.set(id, { tier: r.tier as ModelTier, reason: r.reason });
    }

    const tenantPlans = new Map<TenantPlanTier, TenantPlan>();
    for (const [id, p] of Object.entries(raw.tenant_plans)) {
      tenantPlans.set(id as TenantPlanTier, {
        allowedTiers: p.allowed_tiers as ModelTier[],
        maxRequestsPerDay: p.max_requests_per_day,
        maxTokensPerDay: p.max_tokens_per_day,
        maxCostPerDayUsd: p.max_cost_per_day_usd,
        priority: p.priority as TenantPlan['priority'],
        forceFreeModels: p.force_free_models,
        allowedModels: p.allowed_models,
        preferredProviders: p.preferred_providers,
      });
    }

    logger.info(
      { tierCount: tiers.size, taskRouteCount: taskRoutes.size, planCount: tenantPlans.size },
      'Routing config loaded',
    );

    return new EnhancedModelRouter(registry, tiers, taskRoutes, tenantPlans, raw.circuit_breaker);
  }

  // -------------------------------------------------------------------------
  // Route a request
  // -------------------------------------------------------------------------

  /**
   * Route a request to the best available model based on task, plan, budget, and constraints.
   */
  route(request: RoutingRequest): RoutingDecision {
    // 1. Determine tier
    const tier = this.resolveTier(request);
    const tierConfig = this.tiers.get(tier);
    if (!tierConfig) {
      throw new Error(`Unknown routing tier: ${tier}`);
    }

    // 2. Check tenant plan limits
    if (request.tenantPlan && request.tenantId) {
      const plan = this.tenantPlans.get(request.tenantPlan);
      if (plan) {
        this.validatePlanAccess(plan, tier, request.tenantId);

        // Force free models for free tier
        if (plan.forceFreeModels && plan.allowedModels) {
          const freeModel = this.findAvailableFromList(plan.allowedModels, request);
          if (freeModel) {
            return {
              modelId: freeModel.id,
              model: freeModel,
              tier,
              reason: `Free tier: ${freeModel.displayName}`,
              fallbacks: plan.allowedModels.filter((m) => m !== freeModel.id),
              estimatedLatencyClass: freeModel.latencyClass,
            };
          }
        }
      }
    }

    // 3. Try primary model
    const primaryModel = this.tryResolveModel(tierConfig.primary, request);
    if (primaryModel) {
      return {
        modelId: primaryModel.id,
        model: primaryModel,
        tier,
        reason: `Primary for ${tier}: ${primaryModel.displayName}`,
        fallbacks: [...tierConfig.fallbackChain],
        estimatedLatencyClass: primaryModel.latencyClass,
      };
    }

    // 4. Walk fallback chain
    for (const fallbackId of tierConfig.fallbackChain) {
      const fallbackModel = this.tryResolveModel(fallbackId, request);
      if (fallbackModel) {
        logger.warn(
          { tier, primary: tierConfig.primary, fallback: fallbackId },
          'Primary unavailable, using fallback',
        );
        const remainingFallbacks = tierConfig.fallbackChain.slice(
          tierConfig.fallbackChain.indexOf(fallbackId) + 1,
        );
        return {
          modelId: fallbackModel.id,
          model: fallbackModel,
          tier,
          reason: `Fallback for ${tier}: ${fallbackModel.displayName} (primary ${tierConfig.primary} unavailable)`,
          fallbacks: [...remainingFallbacks],
          estimatedLatencyClass: fallbackModel.latencyClass,
        };
      }
    }

    // 5. Last resort: try local models
    const localTier = this.tiers.get('local_only');
    if (localTier && tier !== 'local_only') {
      const localModel = this.tryResolveModel(localTier.primary, request);
      if (localModel) {
        logger.warn({ tier, requestedTier: tier }, 'All cloud models unavailable, falling back to local');
        return {
          modelId: localModel.id,
          model: localModel,
          tier: 'local_only',
          reason: `Emergency local fallback: ${localModel.displayName}`,
          fallbacks: [...localTier.fallbackChain],
          estimatedLatencyClass: localModel.latencyClass,
        };
      }
    }

    throw new Error(`No available model for tier ${tier} — all providers are down or filtered out`);
  }

  // -------------------------------------------------------------------------
  // Usage tracking
  // -------------------------------------------------------------------------

  /** Record a completed request for usage tracking. */
  recordUsage(record: UsageRecord): void {
    this.usageTracker.record(record);
  }

  /** Get daily usage stats for a tenant. */
  getDailyUsage(tenantId: string, date?: string): { requests: number; tokens: number; costUsd: number } {
    return this.usageTracker.getDailyUsage(tenantId, date);
  }

  // -------------------------------------------------------------------------
  // Circuit breaker
  // -------------------------------------------------------------------------

  /** Record a successful call to a provider. */
  recordProviderSuccess(provider: string): void {
    this.circuitBreaker.recordSuccess(provider);
  }

  /** Record a failed call to a provider. */
  recordProviderFailure(provider: string): void {
    this.circuitBreaker.recordFailure(provider);
  }

  /** Get circuit breaker status for all providers. */
  getCircuitBreakerStatuses(): ReadonlyArray<CircuitBreakerState> {
    return this.circuitBreaker.getAllStatuses();
  }

  // -------------------------------------------------------------------------
  // Accessors
  // -------------------------------------------------------------------------

  /** Get the task-to-tier mapping for a task type. */
  getTaskRoute(taskType: string): TaskRoute | undefined {
    return this.taskRoutes.get(taskType);
  }

  /** Get all available task types. */
  listTaskTypes(): ReadonlyArray<string> {
    return Array.from(this.taskRoutes.keys());
  }

  /** Get a tenant plan configuration. */
  getTenantPlan(planTier: TenantPlanTier): TenantPlan | undefined {
    return this.tenantPlans.get(planTier);
  }

  /** Get tier configuration. */
  getTierConfig(tier: ModelTier): TierConfig | undefined {
    return this.tiers.get(tier);
  }

  // -------------------------------------------------------------------------
  // Private helpers
  // -------------------------------------------------------------------------

  private resolveTier(request: RoutingRequest): ModelTier {
    // Explicit tier takes priority
    if (request.tier) return request.tier;

    // Task-based routing
    if (request.taskType) {
      const taskRoute = this.taskRoutes.get(request.taskType);
      if (taskRoute) return taskRoute.tier;
    }

    // Context length heuristic
    if (request.contextLength && request.contextLength > 200000) {
      return 'long_context';
    }

    // Vision requirement
    if (request.requireVision) return 'vision';

    // Thinking/reasoning requirement
    if (request.requireThinking) return 'reasoning_deep';

    // Cost-constrained: go cheap
    if (request.maxCostUsd !== undefined && request.maxCostUsd < 0.05) {
      return 'cheap_fast';
    }

    // Latency-constrained: go fast
    if (request.maxLatencyMs !== undefined && request.maxLatencyMs < 5000) {
      return 'cheap_fast';
    }

    // Default to reasoning_fast
    return 'reasoning_fast';
  }

  private tryResolveModel(modelId: string, request: RoutingRequest): ModelEntry | undefined {
    const model = this.registry.getModel(modelId);
    if (!model) return undefined;

    // Check circuit breaker
    if (!this.circuitBreaker.isAvailable(model.provider)) return undefined;

    // Check capability requirements
    if (request.requireVision && !model.supportsVision) return undefined;
    if (request.requireTools && !model.supportsTools) return undefined;
    if (request.requireThinking && !model.supportsThinking) return undefined;

    // Check context fits
    if (request.contextLength && request.contextLength > model.contextWindow) return undefined;

    // Check preferred provider
    if (request.preferredProvider && model.provider !== request.preferredProvider) {
      // Preferred but not required — still return as candidate
      // The caller can decide to skip
    }

    return model;
  }

  private findAvailableFromList(
    modelIds: ReadonlyArray<string>,
    request: RoutingRequest,
  ): ModelEntry | undefined {
    for (const id of modelIds) {
      const model = this.tryResolveModel(id, request);
      if (model) return model;
    }
    return undefined;
  }

  private validatePlanAccess(plan: TenantPlan, tier: ModelTier, tenantId: string): void {
    // Check tier is allowed
    if (!plan.allowedTiers.includes(tier)) {
      throw new Error(`Tier ${tier} not available on current plan. Allowed: ${plan.allowedTiers.join(', ')}`);
    }

    // Check usage limits
    if (!this.usageTracker.isWithinLimits(tenantId, plan)) {
      throw new Error(`Daily usage limit exceeded for tenant ${tenantId}`);
    }
  }
}
