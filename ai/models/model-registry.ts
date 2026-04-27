import { readFileSync } from 'fs';
import { resolve } from 'path';
import pino from 'pino';

const logger = pino({ name: 'model-registry' });

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export type ModelTier =
  | 'reasoning_deep'
  | 'reasoning_fast'
  | 'cheap_fast'
  | 'long_context'
  | 'code_specialist'
  | 'vision'
  | 'local_only';

export type LatencyClass = 'fast' | 'medium' | 'slow' | 'variable';

export type ModelCapability =
  | 'text'
  | 'code'
  | 'analysis'
  | 'reasoning'
  | 'vision'
  | 'tool_use'
  | 'embedding';

export interface ModelPricing {
  readonly inputPer1m: number;
  readonly outputPer1m: number;
  readonly cacheReadPer1m?: number;
  readonly cacheWritePer1m?: number;
}

export interface ModelEntry {
  readonly id: string;
  readonly provider: string;
  readonly displayName: string;
  readonly tier: ModelTier;
  readonly contextWindow: number;
  readonly maxOutput: number;
  readonly pricing: ModelPricing;
  readonly capabilities: ReadonlyArray<ModelCapability>;
  readonly latencyClass: LatencyClass;
  readonly supportsStreaming: boolean;
  readonly supportsTools: boolean;
  readonly supportsVision: boolean;
  readonly supportsThinking: boolean;
}

export interface ProviderConfig {
  readonly name: string;
  readonly baseUrl: string | null;
  readonly authHeader: string | null;
  readonly authPrefix?: string;
  readonly envKey: string | null;
}

export interface ModelFilter {
  readonly provider?: string;
  readonly tier?: ModelTier;
  readonly capability?: ModelCapability;
  readonly maxInputCostPer1m?: number;
  readonly minContextWindow?: number;
  readonly supportsTools?: boolean;
  readonly supportsVision?: boolean;
  readonly supportsThinking?: boolean;
  readonly latencyClass?: LatencyClass;
}

export interface CostEstimate {
  readonly inputCost: number;
  readonly outputCost: number;
  readonly totalCost: number;
}

// ---------------------------------------------------------------------------
// YAML parser (minimal, avoids heavy dependency)
// ---------------------------------------------------------------------------

interface RawCatalog {
  readonly providers: Record<string, RawProvider>;
  readonly models: Record<string, RawModel>;
}

interface RawProvider {
  readonly name: string;
  readonly base_url: string | null;
  readonly auth_header: string | null;
  readonly auth_prefix?: string;
  readonly env_key: string | null;
}

interface RawModel {
  readonly provider: string;
  readonly display_name: string;
  readonly tier: string;
  readonly context_window: number;
  readonly max_output: number;
  readonly pricing: {
    readonly input_per_1m: number;
    readonly output_per_1m: number;
    readonly cache_read_per_1m?: number;
    readonly cache_write_per_1m?: number;
  };
  readonly capabilities: ReadonlyArray<string>;
  readonly latency_class: string;
  readonly supports_streaming: boolean;
  readonly supports_tools: boolean;
  readonly supports_vision: boolean;
  readonly supports_thinking: boolean;
}

function parseYamlCatalog(content: string): RawCatalog {
  // Use gray-matter's yaml parser or a simple YAML lib
  // For production, we rely on the `yaml` package or `gray-matter`
  // This is a dynamic import pattern to keep the module flexible
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const yaml = require('yaml') as { parse: (s: string) => unknown };
    return yaml.parse(content) as RawCatalog;
  } catch {
    // Fallback: try gray-matter which is already in dependencies
    const matter = require('gray-matter') as { (s: string): { data: unknown } };
    // gray-matter expects front-matter format; wrap the content
    const result = matter(`---\n${content}\n---`);
    return result.data as RawCatalog;
  }
}

// ---------------------------------------------------------------------------
// ModelRegistry
// ---------------------------------------------------------------------------

export class ModelRegistry {
  private readonly models: ReadonlyMap<string, ModelEntry>;
  private readonly providers: ReadonlyMap<string, ProviderConfig>;
  private readonly tierIndex: ReadonlyMap<ModelTier, ReadonlyArray<ModelEntry>>;
  private readonly providerIndex: ReadonlyMap<string, ReadonlyArray<ModelEntry>>;

  private constructor(
    models: ReadonlyMap<string, ModelEntry>,
    providers: ReadonlyMap<string, ProviderConfig>,
  ) {
    this.models = models;
    this.providers = providers;
    this.tierIndex = ModelRegistry.buildTierIndex(models);
    this.providerIndex = ModelRegistry.buildProviderIndex(models);
  }

  /**
   * Load the model catalog from the YAML file on disk.
   * Call once at startup.
   */
  static fromFile(catalogPath?: string): ModelRegistry {
    const filePath = catalogPath ?? resolve(__dirname, 'catalog.yaml');
    const content = readFileSync(filePath, 'utf-8');
    return ModelRegistry.fromYaml(content);
  }

  /**
   * Load from raw YAML string (useful for testing).
   */
  static fromYaml(yamlContent: string): ModelRegistry {
    const raw = parseYamlCatalog(yamlContent);

    const providers = new Map<string, ProviderConfig>();
    for (const [id, p] of Object.entries(raw.providers)) {
      providers.set(id, {
        name: p.name,
        baseUrl: p.base_url,
        authHeader: p.auth_header,
        authPrefix: p.auth_prefix,
        envKey: p.env_key,
      });
    }

    const models = new Map<string, ModelEntry>();
    for (const [id, m] of Object.entries(raw.models)) {
      models.set(id, {
        id,
        provider: m.provider,
        displayName: m.display_name,
        tier: m.tier as ModelTier,
        contextWindow: m.context_window,
        maxOutput: m.max_output,
        pricing: {
          inputPer1m: m.pricing.input_per_1m,
          outputPer1m: m.pricing.output_per_1m,
          cacheReadPer1m: m.pricing.cache_read_per_1m,
          cacheWritePer1m: m.pricing.cache_write_per_1m,
        },
        capabilities: m.capabilities as ModelCapability[],
        latencyClass: m.latency_class as LatencyClass,
        supportsStreaming: m.supports_streaming,
        supportsTools: m.supports_tools,
        supportsVision: m.supports_vision,
        supportsThinking: m.supports_thinking,
      });
    }

    logger.info({ modelCount: models.size, providerCount: providers.size }, 'Model catalog loaded');
    return new ModelRegistry(models, providers);
  }

  // -------------------------------------------------------------------------
  // Queries
  // -------------------------------------------------------------------------

  /** Get a single model by ID. Returns undefined if not found. */
  getModel(id: string): ModelEntry | undefined {
    return this.models.get(id);
  }

  /** Get a model by ID, throwing if not found. */
  getModelOrThrow(id: string): ModelEntry {
    const model = this.models.get(id);
    if (!model) {
      throw new Error(`Model not found in catalog: ${id}`);
    }
    return model;
  }

  /** List all models, optionally filtered. */
  listModels(filter?: ModelFilter): ReadonlyArray<ModelEntry> {
    let results = Array.from(this.models.values());

    if (filter) {
      if (filter.provider) {
        results = results.filter((m) => m.provider === filter.provider);
      }
      if (filter.tier) {
        results = results.filter((m) => m.tier === filter.tier);
      }
      if (filter.capability) {
        results = results.filter((m) => m.capabilities.includes(filter.capability!));
      }
      if (filter.maxInputCostPer1m !== undefined) {
        results = results.filter((m) => m.pricing.inputPer1m <= filter.maxInputCostPer1m!);
      }
      if (filter.minContextWindow !== undefined) {
        results = results.filter((m) => m.contextWindow >= filter.minContextWindow!);
      }
      if (filter.supportsTools !== undefined) {
        results = results.filter((m) => m.supportsTools === filter.supportsTools);
      }
      if (filter.supportsVision !== undefined) {
        results = results.filter((m) => m.supportsVision === filter.supportsVision);
      }
      if (filter.supportsThinking !== undefined) {
        results = results.filter((m) => m.supportsThinking === filter.supportsThinking);
      }
      if (filter.latencyClass) {
        results = results.filter((m) => m.latencyClass === filter.latencyClass);
      }
    }

    return results;
  }

  /** Get all models in a specific tier. */
  getModelsByTier(tier: ModelTier): ReadonlyArray<ModelEntry> {
    return this.tierIndex.get(tier) ?? [];
  }

  /** Get all models from a specific provider. */
  getModelsByProvider(provider: string): ReadonlyArray<ModelEntry> {
    return this.providerIndex.get(provider) ?? [];
  }

  /** Get provider configuration. */
  getProvider(id: string): ProviderConfig | undefined {
    return this.providers.get(id);
  }

  /** List all provider IDs. */
  listProviders(): ReadonlyArray<string> {
    return Array.from(this.providers.keys());
  }

  /** Total number of models in the catalog. */
  get size(): number {
    return this.models.size;
  }

  // -------------------------------------------------------------------------
  // Cost Estimation
  // -------------------------------------------------------------------------

  /**
   * Estimate cost for a request given input/output token counts.
   */
  estimateCost(modelId: string, inputTokens: number, outputTokens: number): CostEstimate {
    const model = this.getModelOrThrow(modelId);
    const inputCost = (inputTokens / 1_000_000) * model.pricing.inputPer1m;
    const outputCost = (outputTokens / 1_000_000) * model.pricing.outputPer1m;
    return {
      inputCost: Math.round(inputCost * 1_000_000) / 1_000_000,
      outputCost: Math.round(outputCost * 1_000_000) / 1_000_000,
      totalCost: Math.round((inputCost + outputCost) * 1_000_000) / 1_000_000,
    };
  }

  /**
   * Find the cheapest model that meets the given requirements.
   */
  findCheapest(filter?: ModelFilter): ModelEntry | undefined {
    const candidates = this.listModels(filter);
    if (candidates.length === 0) return undefined;

    return [...candidates].sort((a, b) => {
      const costA = a.pricing.inputPer1m + a.pricing.outputPer1m;
      const costB = b.pricing.inputPer1m + b.pricing.outputPer1m;
      return costA - costB;
    })[0];
  }

  // -------------------------------------------------------------------------
  // Health Checking
  // -------------------------------------------------------------------------

  /**
   * Ping each provider to check connectivity.
   * Returns a map of provider ID to health status.
   */
  async checkProviderHealth(): Promise<ReadonlyMap<string, boolean>> {
    const results = new Map<string, boolean>();

    const checks = Array.from(this.providers.entries()).map(async ([id, provider]) => {
      if (!provider.baseUrl) {
        // AWS Bedrock or null — skip HTTP ping
        results.set(id, true);
        return;
      }

      try {
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 5000);

        const headers: Record<string, string> = {};
        if (provider.authHeader && provider.envKey) {
          const key = process.env[provider.envKey];
          if (key) {
            const prefix = provider.authPrefix ?? '';
            headers[provider.authHeader] = `${prefix}${key}`;
          }
        }

        // HEAD request to base URL — just checking connectivity
        const response = await fetch(provider.baseUrl, {
          method: 'HEAD',
          headers,
          signal: controller.signal,
        });
        clearTimeout(timeoutId);

        // 2xx or 4xx (auth error but reachable) both count as "up"
        results.set(id, response.status < 500);
      } catch (error) {
        logger.warn({ provider: id, error }, 'Provider health check failed');
        results.set(id, false);
      }
    });

    await Promise.allSettled(checks);
    return results;
  }

  // -------------------------------------------------------------------------
  // Private helpers
  // -------------------------------------------------------------------------

  private static buildTierIndex(models: ReadonlyMap<string, ModelEntry>): ReadonlyMap<ModelTier, ReadonlyArray<ModelEntry>> {
    const index = new Map<ModelTier, ModelEntry[]>();
    for (const model of models.values()) {
      const existing = index.get(model.tier) ?? [];
      existing.push(model);
      index.set(model.tier, existing);
    }
    return index;
  }

  private static buildProviderIndex(models: ReadonlyMap<string, ModelEntry>): ReadonlyMap<string, ReadonlyArray<ModelEntry>> {
    const index = new Map<string, ModelEntry[]>();
    for (const model of models.values()) {
      const existing = index.get(model.provider) ?? [];
      existing.push(model);
      index.set(model.provider, existing);
    }
    return index;
  }
}
