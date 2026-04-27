import { readFileSync, existsSync } from 'fs';
import { resolve } from 'path';
import pino from 'pino';

const logger = pino({ name: 'engine-manager' });

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export type EngineType = 'paid' | 'openrouter-free' | 'local-ollama';

export interface EngineConfig {
  readonly type: EngineType;
  readonly description: string;
  readonly env: Readonly<Record<string, string>>;
}

export interface ProviderCredential {
  readonly provider: string;
  readonly apiKey: string;
  readonly baseUrl: string;
}

export interface EngineHealthStatus {
  readonly engine: EngineType;
  readonly healthy: boolean;
  readonly providers: ReadonlyArray<{
    readonly name: string;
    readonly reachable: boolean;
    readonly latencyMs: number;
  }>;
  readonly timestamp: string;
}

// ---------------------------------------------------------------------------
// Engine env file parser
// ---------------------------------------------------------------------------

function parseEnvFile(content: string): Record<string, string> {
  const env: Record<string, string> = {};
  for (const line of content.split('\n')) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eqIndex = trimmed.indexOf('=');
    if (eqIndex === -1) continue;
    const key = trimmed.slice(0, eqIndex).trim();
    const value = trimmed.slice(eqIndex + 1).trim();
    if (value) {
      env[key] = value;
    }
  }
  return env;
}

// ---------------------------------------------------------------------------
// Provider URL mapping
// ---------------------------------------------------------------------------

const PROVIDER_HEALTH_URLS: Readonly<Record<string, string>> = {
  anthropic: 'https://api.anthropic.com/v1/messages',
  openai: 'https://api.openai.com/v1/models',
  google: 'https://generativelanguage.googleapis.com/v1beta/models',
  mistral: 'https://api.mistral.ai/v1/models',
  cohere: 'https://api.cohere.com/v2/models',
  deepseek: 'https://api.deepseek.com/v1/models',
  groq: 'https://api.groq.com/openai/v1/models',
  together: 'https://api.together.xyz/v1/models',
  fireworks: 'https://api.fireworks.ai/inference/v1/models',
  openrouter: 'https://openrouter.ai/api/v1/models',
  ollama: 'http://localhost:11434/api/tags',
};

const PROVIDER_KEY_MAP: Readonly<Record<string, string>> = {
  anthropic: 'ANTHROPIC_API_KEY',
  openai: 'OPENAI_API_KEY',
  google: 'GOOGLE_AI_API_KEY',
  mistral: 'MISTRAL_API_KEY',
  cohere: 'COHERE_API_KEY',
  deepseek: 'DEEPSEEK_API_KEY',
  groq: 'GROQ_API_KEY',
  together: 'TOGETHER_API_KEY',
  fireworks: 'FIREWORKS_API_KEY',
  openrouter: 'OPENROUTER_API_KEY',
};

// ---------------------------------------------------------------------------
// EngineManager
// ---------------------------------------------------------------------------

export class EngineManager {
  private currentEngine: EngineConfig;
  private readonly engines: ReadonlyMap<EngineType, EngineConfig>;

  private constructor(engines: ReadonlyMap<EngineType, EngineConfig>, initial: EngineType) {
    this.engines = engines;
    const engine = engines.get(initial);
    if (!engine) {
      throw new Error(`Engine '${initial}' not found. Available: ${Array.from(engines.keys()).join(', ')}`);
    }
    this.currentEngine = engine;
    logger.info({ engine: initial, description: engine.description }, 'Engine manager initialized');
  }

  /**
   * Create an EngineManager by loading all engine env files from the engines directory.
   */
  static create(enginesDir?: string, initialEngine?: EngineType): EngineManager {
    const dir = enginesDir ?? resolve(__dirname);
    const engines = new Map<EngineType, EngineConfig>();

    const engineFiles: ReadonlyArray<{ type: EngineType; filename: string }> = [
      { type: 'paid', filename: 'paid.env' },
      { type: 'openrouter-free', filename: 'openrouter-free.env' },
      { type: 'local-ollama', filename: 'local-ollama.env' },
    ];

    for (const { type, filename } of engineFiles) {
      const filePath = resolve(dir, filename);
      if (existsSync(filePath)) {
        const content = readFileSync(filePath, 'utf-8');
        const env = parseEnvFile(content);
        engines.set(type, {
          type,
          description: env['AI_ENGINE_DESCRIPTION'] ?? type,
          env,
        });
      } else {
        logger.warn({ file: filePath }, 'Engine env file not found, skipping');
      }
    }

    if (engines.size === 0) {
      throw new Error(`No engine env files found in ${dir}`);
    }

    const initial = initialEngine ?? (process.env['AI_ENGINE'] as EngineType | undefined) ?? 'paid';
    // Fall back to whatever is available if requested engine missing
    const effectiveInitial = engines.has(initial) ? initial : engines.keys().next().value!;
    return new EngineManager(engines, effectiveInitial);
  }

  // -------------------------------------------------------------------------
  // Engine switching
  // -------------------------------------------------------------------------

  /**
   * Switch to a different engine. Applies the engine's env vars to the process.
   */
  switchEngine(engineType: EngineType): EngineConfig {
    const engine = this.engines.get(engineType);
    if (!engine) {
      throw new Error(`Engine '${engineType}' not available. Available: ${this.listEngines().join(', ')}`);
    }

    // Apply engine env vars to process.env
    for (const [key, value] of Object.entries(engine.env)) {
      process.env[key] = value;
    }

    this.currentEngine = engine;
    logger.info({ engine: engineType, description: engine.description }, 'Switched engine');
    return engine;
  }

  /** Get the current active engine. */
  getCurrentEngine(): EngineConfig {
    return this.currentEngine;
  }

  /** List all available engine types. */
  listEngines(): ReadonlyArray<EngineType> {
    return Array.from(this.engines.keys());
  }

  /** Get a specific engine configuration. */
  getEngine(type: EngineType): EngineConfig | undefined {
    return this.engines.get(type);
  }

  // -------------------------------------------------------------------------
  // API Key access
  // -------------------------------------------------------------------------

  /**
   * Get the API key for a specific provider from the current engine.
   * Checks current engine env first, then falls back to process.env.
   */
  getApiKey(provider: string): string | undefined {
    const envKey = PROVIDER_KEY_MAP[provider];
    if (!envKey) return undefined;
    return this.currentEngine.env[envKey] || process.env[envKey];
  }

  /**
   * Get all configured provider credentials for the current engine.
   */
  getConfiguredProviders(): ReadonlyArray<ProviderCredential> {
    const providers: ProviderCredential[] = [];

    for (const [provider, envKey] of Object.entries(PROVIDER_KEY_MAP)) {
      const apiKey = this.currentEngine.env[envKey] || process.env[envKey];
      const baseUrlKey = `${provider.toUpperCase()}_BASE_URL`;
      const baseUrl = this.currentEngine.env[baseUrlKey] || process.env[baseUrlKey] || PROVIDER_HEALTH_URLS[provider] || '';

      if (apiKey) {
        providers.push({ provider, apiKey, baseUrl });
      }
    }

    // Ollama has no key
    if (this.currentEngine.type === 'local-ollama') {
      const ollamaUrl = this.currentEngine.env['OLLAMA_BASE_URL'] || 'http://localhost:11434/api';
      providers.push({ provider: 'ollama', apiKey: '', baseUrl: ollamaUrl });
    }

    return providers;
  }

  /**
   * Get the model assignment for a given role from the current engine.
   */
  getModelAssignment(role: 'default' | 'reasoning' | 'fast' | 'code' | 'vision' | 'embedding' | 'reranker'): string | undefined {
    const keyMap: Record<string, string> = {
      default: 'AI_DEFAULT_MODEL',
      reasoning: 'AI_REASONING_MODEL',
      fast: 'AI_FAST_MODEL',
      code: 'AI_CODE_MODEL',
      vision: 'AI_VISION_MODEL',
      embedding: 'AI_EMBEDDING_MODEL',
      reranker: 'AI_RERANKER_MODEL',
    };
    const envKey = keyMap[role];
    if (!envKey) return undefined;
    return this.currentEngine.env[envKey] || process.env[envKey] || undefined;
  }

  /**
   * Get the routing strategy from the current engine.
   */
  getRoutingStrategy(): string {
    return this.currentEngine.env['AI_ROUTING_STRATEGY'] || process.env['AI_ROUTING_STRATEGY'] || 'complexity_based';
  }

  // -------------------------------------------------------------------------
  // Health monitoring
  // -------------------------------------------------------------------------

  /**
   * Check health of all providers in the current engine.
   */
  async checkHealth(): Promise<EngineHealthStatus> {
    const providers = this.getConfiguredProviders();
    const results: Array<{ name: string; reachable: boolean; latencyMs: number }> = [];

    const checks = providers.map(async (provider) => {
      const healthUrl = PROVIDER_HEALTH_URLS[provider.provider];
      if (!healthUrl) {
        results.push({ name: provider.provider, reachable: false, latencyMs: -1 });
        return;
      }

      const start = Date.now();
      try {
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 5000);

        const headers: Record<string, string> = {};
        if (provider.apiKey) {
          if (provider.provider === 'anthropic') {
            headers['x-api-key'] = provider.apiKey;
          } else {
            headers['Authorization'] = `Bearer ${provider.apiKey}`;
          }
        }

        const response = await fetch(healthUrl, {
          method: 'GET',
          headers,
          signal: controller.signal,
        });
        clearTimeout(timeoutId);

        const latencyMs = Date.now() - start;
        // 2xx or 4xx (auth) are "reachable"
        results.push({ name: provider.provider, reachable: response.status < 500, latencyMs });
      } catch {
        results.push({ name: provider.provider, reachable: false, latencyMs: Date.now() - start });
      }
    });

    await Promise.allSettled(checks);

    const healthy = results.some((r) => r.reachable);
    return {
      engine: this.currentEngine.type,
      healthy,
      providers: results,
      timestamp: new Date().toISOString(),
    };
  }

  /**
   * Auto-select the best available engine based on health checks.
   * Tries paid first, then openrouter-free, then local-ollama.
   */
  async autoSelectEngine(): Promise<EngineConfig> {
    const preference: ReadonlyArray<EngineType> = ['paid', 'openrouter-free', 'local-ollama'];

    for (const engineType of preference) {
      if (!this.engines.has(engineType)) continue;

      // Temporarily switch to check health
      const previousEngine = this.currentEngine;
      try {
        this.switchEngine(engineType);
        const health = await this.checkHealth();
        if (health.healthy) {
          logger.info({ engine: engineType }, 'Auto-selected engine');
          return this.currentEngine;
        }
      } catch {
        // Switch back and try next
        this.currentEngine = previousEngine;
      }
    }

    // If nothing works, stay with current
    logger.warn('No healthy engine found, keeping current engine');
    return this.currentEngine;
  }
}
