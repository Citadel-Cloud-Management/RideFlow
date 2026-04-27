import { z } from 'zod';
import pino from 'pino';

// ---------------------------------------------------------------------------
// Core
// ---------------------------------------------------------------------------

export {
  AnthropicClient,
  OpenAIClient,
  ModelRouter,
} from '../core/llm-client.js';

export type {
  LLMClient,
  Message,
  CompletionOptions,
  CompletionResult,
  StreamChunk,
  EmbeddingResult,
  ModelConfig,
  TokenBudget,
  RoutingStrategy,
} from '../core/llm-client.js';

export { RAGPipeline, OpenSearchDocumentStore } from '../core/rag-pipeline.js';

export type {
  DocumentChunk,
  SearchFilter,
  SearchResult,
  IngestOptions,
  RetrieveOptions,
  AugmentedContext,
  DocumentStore,
} from '../core/rag-pipeline.js';

// ---------------------------------------------------------------------------
// Agents
// ---------------------------------------------------------------------------

export { AgentRuntime } from '../agents/agent-runtime.js';

export type {
  AgentState,
  AgentEvent,
  AgentConfig,
  AgentRequest,
  AgentResponse,
} from '../agents/agent-runtime.js';

export { MemoryManager, ShortTermMemory, LongTermMemory, WorkingMemory } from '../agents/memory-manager.js';

export type {
  ConversationEntry,
  WorkingMemoryState,
  MemoryManagerConfig,
} from '../agents/memory-manager.js';

// ---------------------------------------------------------------------------
// Coordination
// ---------------------------------------------------------------------------

export { AgentRouter } from '../coordination/agent-router.js';

export type {
  AgentType,
  RoutingDecision,
  IncomingRequest,
} from '../coordination/agent-router.js';

// ---------------------------------------------------------------------------
// API Routers
// ---------------------------------------------------------------------------

export { aiGatewayRouter } from '../api/ai-gateway.js';
export { adminAIRouter } from '../api/admin-ai.js';

// ---------------------------------------------------------------------------
// Model Catalog, Router & Engine Management
// ---------------------------------------------------------------------------

export { ModelRegistry } from '../models/model-registry.js';
export type { ModelEntry, ModelFilter, ModelTier, ModelCapability, ModelPricing, LatencyClass, CostEstimate } from '../models/model-registry.js';

export { EnhancedModelRouter } from '../models/router.js';
export type { TierConfig, TaskRoute, TenantPlan, TenantPlanTier, RoutingRequest, RoutingDecision, CircuitBreakerState, UsageRecord } from '../models/router.js';

export { EngineManager } from '../engines/engine-manager.js';
export type { EngineType, EngineConfig, ProviderCredential, EngineHealthStatus } from '../engines/engine-manager.js';

// ---------------------------------------------------------------------------
// Infrastructure (re-export key singletons)
// ---------------------------------------------------------------------------

export { aiTracer, aiMetrics, AILogger } from '../infrastructure/observability.js';
export { aiHealthCheck, aiErrorHandler, retryStrategy } from '../infrastructure/error-handling.js';
export { aiEventBus, AI_EVENT_TYPES } from '../infrastructure/event-bus.js';

// ---------------------------------------------------------------------------
// Environment config
// ---------------------------------------------------------------------------

const envSchema = z.object({
  ANTHROPIC_API_KEY: z.string().min(1, 'ANTHROPIC_API_KEY is required'),
  OPENAI_API_KEY: z.string().optional(),
  OPENSEARCH_URL: z.string().url().default('https://localhost:9200'),
  REDIS_URL: z.string().url().default('redis://localhost:6379'),
  KAFKA_BROKERS: z.string().default('localhost:9092'),
  AI_DEFAULT_MODEL: z.string().default('claude-sonnet-4-6'),
  AI_REASONING_MODEL: z.string().default('claude-opus-4-6'),
  AI_FAST_MODEL: z.string().default('claude-haiku-4-5'),
  AI_ROUTING_STRATEGY: z.enum(['complexity_based', 'cost_optimized', 'latency_optimized']).default('complexity_based'),
  AI_PORT: z.coerce.number().default(3100),
  NODE_ENV: z.enum(['development', 'staging', 'production']).default('development'),
  LOG_LEVEL: z.string().default('info'),
});

export type AIConfig = z.infer<typeof envSchema>;

// ---------------------------------------------------------------------------
// Initialization
// ---------------------------------------------------------------------------

const logger = pino({ name: 'rideflow-ai' });

export interface AISubsystem {
  readonly config: AIConfig;
  readonly modelRouter: ModelRouter;
  readonly ragPipeline: RAGPipeline;
  readonly memoryManager: MemoryManager;
  readonly agentRouter: AgentRouter;
}

/**
 * Initialize the AI subsystem with validated environment configuration.
 *
 * Call this once at application startup. It creates LLM clients, the RAG
 * pipeline, the memory manager, and the agent router. Returns everything
 * needed to mount the Express routers and run agent requests.
 */
export async function initializeAI(envOverrides?: Partial<Record<string, string>>): Promise<AISubsystem> {
  const env = { ...process.env, ...envOverrides };
  const config = envSchema.parse(env);

  logger.info({ model: config.AI_DEFAULT_MODEL, strategy: config.AI_ROUTING_STRATEGY }, 'Initializing AI subsystem');

  // --- LLM clients ---
  const anthropicClient = new AnthropicClient(config.ANTHROPIC_API_KEY);
  const clients = new Map<string, LLMClient>([['anthropic', anthropicClient]]);

  if (config.OPENAI_API_KEY) {
    const openaiClient = new OpenAIClient(config.OPENAI_API_KEY);
    clients.set('openai', openaiClient);
  }

  const modelRouter = new ModelRouter(
    {
      default: config.AI_DEFAULT_MODEL,
      reasoning: config.AI_REASONING_MODEL,
      fast: config.AI_FAST_MODEL,
      routingStrategy: config.AI_ROUTING_STRATEGY,
    },
    clients,
  );

  // --- RAG pipeline ---
  const documentStore = new OpenSearchDocumentStore(config.OPENSEARCH_URL);
  const embeddingClient = clients.get('openai') ?? anthropicClient;
  const ragPipeline = new RAGPipeline(documentStore, embeddingClient);

  // --- Memory ---
  const memoryManager = await MemoryManager.create(
    {
      redisUrl: config.REDIS_URL,
      conversationTtlHours: 24,
      longTermTtlDays: 90,
      maxConversationLength: 50,
    },
    documentStore,
    embeddingClient,
  );

  // --- Agent router ---
  const agentRouter = new AgentRouter(modelRouter);

  logger.info('AI subsystem initialized');

  return { config, modelRouter, ragPipeline, memoryManager, agentRouter };
}

// ---------------------------------------------------------------------------
// Health check
// ---------------------------------------------------------------------------

export interface AIHealthStatus {
  readonly status: 'healthy' | 'degraded' | 'unhealthy';
  readonly checks: Readonly<Record<string, boolean>>;
  readonly timestamp: string;
}

/**
 * Evaluate the health of the AI subsystem.
 *
 * Returns component-level checks for the LLM client, OpenSearch, Redis,
 * and Kafka connectivity. Suitable for Kubernetes readiness probes.
 */
export async function checkAIHealth(): Promise<AIHealthStatus> {
  const health = await aiHealthCheck.evaluate();
  return {
    status: health.status as AIHealthStatus['status'],
    checks: health.checks as Record<string, boolean>,
    timestamp: new Date().toISOString(),
  };
}
