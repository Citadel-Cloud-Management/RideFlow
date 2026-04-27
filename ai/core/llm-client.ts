import Anthropic from '@anthropic-ai/sdk';
import pino from 'pino';

const logger = pino({ name: 'llm-client' });

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface Message {
  readonly role: 'user' | 'assistant' | 'system';
  readonly content: string;
}

export interface CompletionOptions {
  readonly model?: string;
  readonly maxTokens?: number;
  readonly temperature?: number;
  readonly stopSequences?: ReadonlyArray<string>;
  readonly thinkingBudget?: number;
  readonly cacheBreakpoints?: ReadonlyArray<number>;
}

export interface CompletionResult {
  readonly content: string;
  readonly model: string;
  readonly inputTokens: number;
  readonly outputTokens: number;
  readonly stopReason: string;
}

export interface StreamChunk {
  readonly type: 'text' | 'thinking' | 'done';
  readonly content: string;
}

export interface EmbeddingResult {
  readonly vector: ReadonlyArray<number>;
  readonly model: string;
  readonly tokenCount: number;
}

export type RoutingStrategy = 'complexity_based' | 'cost_optimized' | 'latency_optimized';

export interface ModelConfig {
  readonly default: string;
  readonly reasoning: string;
  readonly fast: string;
  readonly routingStrategy: RoutingStrategy;
}

export interface TokenBudget {
  readonly maxThinkingTokens: number;
  readonly maxOutputTokens: number;
  readonly warningThresholdPct: number;
}

const DEFAULT_TOKEN_BUDGET: TokenBudget = {
  maxThinkingTokens: 31999,
  maxOutputTokens: 4096,
  warningThresholdPct: 90,
};

// ---------------------------------------------------------------------------
// Abstract LLM Client
// ---------------------------------------------------------------------------

export interface LLMClient {
  complete(messages: ReadonlyArray<Message>, options?: CompletionOptions): Promise<CompletionResult>;
  stream(messages: ReadonlyArray<Message>, options?: CompletionOptions): AsyncIterable<StreamChunk>;
  embed(text: string): Promise<EmbeddingResult>;
}

// ---------------------------------------------------------------------------
// Retry helper
// ---------------------------------------------------------------------------

async function withRetry<T>(
  fn: () => Promise<T>,
  opts: { readonly maxRetries: number; readonly baseDelayMs: number; readonly maxDelayMs: number },
): Promise<T> {
  for (let attempt = 0; attempt <= opts.maxRetries; attempt++) {
    try {
      return await fn();
    } catch (error: unknown) {
      const status = (error as { status?: number }).status;
      const retryable = status === 429 || (status !== undefined && status >= 500);
      if (attempt === opts.maxRetries || !retryable) {
        throw error;
      }
      const delay = Math.min(opts.baseDelayMs * 2 ** attempt, opts.maxDelayMs);
      const jitter = delay * (0.5 + Math.random() * 0.5);
      logger.warn({ attempt, status, delayMs: Math.round(jitter) }, 'Retrying LLM request');
      await new Promise((resolve) => setTimeout(resolve, jitter));
    }
  }
  throw new Error('Unreachable');
}

// ---------------------------------------------------------------------------
// Anthropic Client
// ---------------------------------------------------------------------------

export class AnthropicClient implements LLMClient {
  private readonly client: Anthropic;
  private readonly budget: TokenBudget;

  constructor(apiKey: string, budget: TokenBudget = DEFAULT_TOKEN_BUDGET) {
    this.client = new Anthropic({ apiKey });
    this.budget = budget;
  }

  async complete(messages: ReadonlyArray<Message>, options: CompletionOptions = {}): Promise<CompletionResult> {
    const thinkingBudget = Math.min(options.thinkingBudget ?? 0, this.budget.maxThinkingTokens);
    const maxTokens = options.maxTokens ?? this.budget.maxOutputTokens;

    const systemMessages = messages.filter((m) => m.role === 'system');
    const conversationMessages = messages.filter((m) => m.role !== 'system');

    const systemPrompt = systemMessages.map((m) => m.content).join('\n\n');
    const apiMessages = conversationMessages.map((m) => ({
      role: m.role as 'user' | 'assistant',
      content: m.content,
    }));

    return withRetry(
      async () => {
        const response = await this.client.messages.create({
          model: options.model ?? 'claude-sonnet-4-6',
          max_tokens: maxTokens + thinkingBudget,
          system: systemPrompt || undefined,
          messages: apiMessages,
          temperature: options.temperature,
          stop_sequences: options.stopSequences as string[] | undefined,
        });

        const content = response.content
          .filter((b): b is Extract<typeof b, { type: 'text' }> => b.type === 'text')
          .map((b) => b.text)
          .join('');

        logger.info({
          model: response.model,
          inputTokens: response.usage.input_tokens,
          outputTokens: response.usage.output_tokens,
          stopReason: response.stop_reason,
        }, 'Anthropic completion finished');

        return {
          content,
          model: response.model,
          inputTokens: response.usage.input_tokens,
          outputTokens: response.usage.output_tokens,
          stopReason: response.stop_reason ?? 'unknown',
        };
      },
      { maxRetries: 3, baseDelayMs: 1000, maxDelayMs: 30000 },
    );
  }

  async *stream(messages: ReadonlyArray<Message>, options: CompletionOptions = {}): AsyncIterable<StreamChunk> {
    const maxTokens = options.maxTokens ?? this.budget.maxOutputTokens;
    const systemMessages = messages.filter((m) => m.role === 'system');
    const conversationMessages = messages.filter((m) => m.role !== 'system');

    const systemPrompt = systemMessages.map((m) => m.content).join('\n\n');
    const apiMessages = conversationMessages.map((m) => ({
      role: m.role as 'user' | 'assistant',
      content: m.content,
    }));

    const stream = this.client.messages.stream({
      model: options.model ?? 'claude-sonnet-4-6',
      max_tokens: maxTokens,
      system: systemPrompt || undefined,
      messages: apiMessages,
      temperature: options.temperature,
    });

    for await (const event of stream) {
      if (event.type === 'content_block_delta') {
        const delta = event.delta as { type: string; text?: string };
        if (delta.type === 'text_delta' && delta.text) {
          yield { type: 'text', content: delta.text };
        }
      }
    }
    yield { type: 'done', content: '' };
  }

  async embed(_text: string): Promise<EmbeddingResult> {
    // Anthropic does not provide an embedding endpoint;
    // delegate to OpenAIClient or a dedicated embedding model.
    throw new Error('Anthropic does not support embeddings. Use OpenAIClient for embedding.');
  }
}

// ---------------------------------------------------------------------------
// OpenAI Client (fallback / embeddings)
// ---------------------------------------------------------------------------

export class OpenAIClient implements LLMClient {
  private readonly apiKey: string;
  private readonly baseUrl: string;

  constructor(apiKey: string, baseUrl = 'https://api.openai.com/v1') {
    this.apiKey = apiKey;
    this.baseUrl = baseUrl;
  }

  async complete(messages: ReadonlyArray<Message>, options: CompletionOptions = {}): Promise<CompletionResult> {
    return withRetry(
      async () => {
        const response = await fetch(`${this.baseUrl}/chat/completions`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${this.apiKey}` },
          body: JSON.stringify({
            model: options.model ?? 'gpt-4o',
            messages: messages.map((m) => ({ role: m.role, content: m.content })),
            max_tokens: options.maxTokens ?? 4096,
            temperature: options.temperature,
            stop: options.stopSequences,
          }),
        });
        if (!response.ok) {
          const err = new Error(`OpenAI API error: ${response.status}`) as Error & { status: number };
          err.status = response.status;
          throw err;
        }
        const data = (await response.json()) as {
          choices: ReadonlyArray<{ message: { content: string }; finish_reason: string }>;
          model: string;
          usage: { prompt_tokens: number; completion_tokens: number };
        };
        return {
          content: data.choices[0]?.message.content ?? '',
          model: data.model,
          inputTokens: data.usage.prompt_tokens,
          outputTokens: data.usage.completion_tokens,
          stopReason: data.choices[0]?.finish_reason ?? 'unknown',
        };
      },
      { maxRetries: 3, baseDelayMs: 1000, maxDelayMs: 30000 },
    );
  }

  async *stream(_messages: ReadonlyArray<Message>, _options?: CompletionOptions): AsyncIterable<StreamChunk> {
    throw new Error('OpenAI streaming not implemented — use AnthropicClient for streaming.');
  }

  async embed(text: string): Promise<EmbeddingResult> {
    return withRetry(
      async () => {
        const response = await fetch(`${this.baseUrl}/embeddings`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${this.apiKey}` },
          body: JSON.stringify({ model: 'text-embedding-3-small', input: text }),
        });
        if (!response.ok) {
          const err = new Error(`OpenAI embed error: ${response.status}`) as Error & { status: number };
          err.status = response.status;
          throw err;
        }
        const data = (await response.json()) as {
          data: ReadonlyArray<{ embedding: ReadonlyArray<number> }>;
          model: string;
          usage: { total_tokens: number };
        };
        return {
          vector: data.data[0]?.embedding ?? [],
          model: data.model,
          tokenCount: data.usage.total_tokens,
        };
      },
      { maxRetries: 3, baseDelayMs: 500, maxDelayMs: 10000 },
    );
  }
}

// ---------------------------------------------------------------------------
// Model Router
// ---------------------------------------------------------------------------

export class ModelRouter {
  private readonly clients: ReadonlyMap<string, LLMClient>;
  private readonly config: ModelConfig;

  constructor(config: ModelConfig, clients: ReadonlyMap<string, LLMClient>) {
    this.config = config;
    this.clients = clients;
  }

  route(messages: ReadonlyArray<Message>, options: CompletionOptions = {}): { client: LLMClient; model: string } {
    if (options.model) {
      const explicit = this.resolveClient(options.model);
      return { client: explicit, model: options.model };
    }

    const model = this.selectModel(messages);
    const client = this.resolveClient(model);
    logger.info({ strategy: this.config.routingStrategy, selectedModel: model }, 'Model routed');
    return { client, model };
  }

  async complete(messages: ReadonlyArray<Message>, options: CompletionOptions = {}): Promise<CompletionResult> {
    const { client, model } = this.route(messages, options);
    return client.complete(messages, { ...options, model });
  }

  async embed(text: string): Promise<EmbeddingResult> {
    // Always use the OpenAI client for embeddings
    const embeddingClient = this.clients.get('openai');
    if (!embeddingClient) {
      throw new Error('No OpenAI client registered for embeddings');
    }
    return embeddingClient.embed(text);
  }

  private selectModel(messages: ReadonlyArray<Message>): string {
    switch (this.config.routingStrategy) {
      case 'complexity_based':
        return this.routeByComplexity(messages);
      case 'cost_optimized':
        return this.config.fast;
      case 'latency_optimized':
        return this.config.fast;
      default: {
        const _exhaustive: never = this.config.routingStrategy;
        throw new Error(`Unknown routing strategy: ${_exhaustive}`);
      }
    }
  }

  private routeByComplexity(messages: ReadonlyArray<Message>): string {
    const totalLength = messages.reduce((sum, m) => sum + m.content.length, 0);
    const lastMessage = messages[messages.length - 1]?.content ?? '';

    const complexityIndicators = [
      'analyze', 'optimize', 'architect', 'design', 'forecast',
      'investigate', 'debug', 'refactor', 'evaluate', 'compare',
    ];
    const hasComplexIntent = complexityIndicators.some((kw) => lastMessage.toLowerCase().includes(kw));

    if (hasComplexIntent || totalLength > 8000) {
      return this.config.reasoning;
    }
    if (totalLength < 500) {
      return this.config.fast;
    }
    return this.config.default;
  }

  private resolveClient(model: string): LLMClient {
    if (model.startsWith('claude')) {
      const client = this.clients.get('anthropic');
      if (!client) throw new Error('No Anthropic client registered');
      return client;
    }
    if (model.startsWith('gpt') || model.startsWith('text-embedding')) {
      const client = this.clients.get('openai');
      if (!client) throw new Error('No OpenAI client registered');
      return client;
    }
    const client = this.clients.get('anthropic') ?? this.clients.get('openai');
    if (!client) throw new Error(`No client registered for model: ${model}`);
    return client;
  }
}
