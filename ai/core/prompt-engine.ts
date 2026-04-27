import { readFile, readdir } from 'node:fs/promises';
import { join } from 'node:path';
import pino from 'pino';
import type { Message } from './llm-client.js';

const logger = pino({ name: 'prompt-engine' });

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface PromptFrontmatter {
  readonly name: string;
  readonly version: string;
  readonly model?: string;
  readonly description?: string;
  readonly author?: string;
  readonly created?: string;
  readonly tags?: ReadonlyArray<string>;
}

export interface PromptTemplate {
  readonly frontmatter: PromptFrontmatter;
  readonly body: string;
  readonly filePath: string;
}

export interface ContextAssemblyOptions {
  readonly systemPrompt: string;
  readonly conversationHistory: ReadonlyArray<Message>;
  readonly toolResults?: ReadonlyArray<{ readonly toolName: string; readonly result: string }>;
  readonly userMessage: string;
  readonly retrievedContext?: string;
  readonly maxTokenEstimate?: number;
}

interface InterpolationVariables {
  readonly [key: string]: string | number | boolean;
}

// Rough token estimation: 1 token ~= 4 characters for English text
const CHARS_PER_TOKEN = 4;
const DEFAULT_MAX_CONTEXT_TOKENS = 100_000;

// ---------------------------------------------------------------------------
// Frontmatter parser
// ---------------------------------------------------------------------------

function parseFrontmatter(raw: string): { frontmatter: PromptFrontmatter; body: string } {
  const frontmatterRegex = /^---\n([\s\S]*?)\n---\n([\s\S]*)$/;
  const match = frontmatterRegex.exec(raw);

  if (!match) {
    return {
      frontmatter: { name: 'unknown', version: '0.0.0' },
      body: raw.trim(),
    };
  }

  const yamlBlock = match[1] ?? '';
  const body = (match[2] ?? '').trim();

  const frontmatter: Record<string, unknown> = {};
  for (const line of yamlBlock.split('\n')) {
    const colonIdx = line.indexOf(':');
    if (colonIdx === -1) continue;
    const key = line.slice(0, colonIdx).trim();
    let value: unknown = line.slice(colonIdx + 1).trim();
    // Handle YAML arrays like [tag1, tag2]
    if (typeof value === 'string' && value.startsWith('[') && value.endsWith(']')) {
      value = value.slice(1, -1).split(',').map((v) => v.trim());
    }
    // Strip surrounding quotes
    if (typeof value === 'string' && value.startsWith('"') && value.endsWith('"')) {
      value = value.slice(1, -1);
    }
    frontmatter[key] = value;
  }

  return {
    frontmatter: {
      name: (frontmatter.name as string) ?? 'unknown',
      version: (frontmatter.version as string) ?? '0.0.0',
      model: frontmatter.model as string | undefined,
      description: frontmatter.description as string | undefined,
      author: frontmatter.author as string | undefined,
      created: frontmatter.created as string | undefined,
      tags: frontmatter.tags as string[] | undefined,
    },
    body,
  };
}

// ---------------------------------------------------------------------------
// Prompt Engine
// ---------------------------------------------------------------------------

export class PromptEngine {
  private readonly templateCache: Map<string, PromptTemplate> = new Map();
  private readonly promptDir: string;

  constructor(promptDir: string) {
    this.promptDir = promptDir;
  }

  /** Load a single template by relative path (e.g. "system/base.md"). */
  async loadTemplate(relativePath: string): Promise<PromptTemplate> {
    const cached = this.templateCache.get(relativePath);
    if (cached) return cached;

    const filePath = join(this.promptDir, relativePath);
    const raw = await readFile(filePath, 'utf-8');
    const { frontmatter, body } = parseFrontmatter(raw);

    const template: PromptTemplate = { frontmatter, body, filePath };
    this.templateCache.set(relativePath, template);

    logger.info({ name: frontmatter.name, version: frontmatter.version, path: relativePath }, 'Prompt template loaded');
    return template;
  }

  /** Pre-load all templates under the prompt directory. */
  async loadAll(): Promise<ReadonlyArray<PromptTemplate>> {
    const templates: PromptTemplate[] = [];
    const walk = async (dir: string, prefix: string): Promise<void> => {
      const entries = await readdir(dir, { withFileTypes: true });
      for (const entry of entries) {
        const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
        if (entry.isDirectory()) {
          await walk(join(dir, entry.name), rel);
        } else if (entry.name.endsWith('.md')) {
          templates.push(await this.loadTemplate(rel));
        }
      }
    };
    await walk(this.promptDir, '');
    logger.info({ count: templates.length }, 'All prompt templates loaded');
    return templates;
  }

  /** Replace {{variable}} placeholders in a template body. */
  interpolate(templateBody: string, variables: InterpolationVariables): string {
    return templateBody.replace(/\{\{(\w+)\}\}/g, (_match, key: string) => {
      const value = variables[key];
      if (value === undefined) {
        logger.warn({ variable: key }, 'Unresolved template variable');
        return `{{${key}}}`;
      }
      return String(value);
    });
  }

  /** Assemble a complete message array for the LLM, respecting token limits. */
  assembleContext(options: ContextAssemblyOptions): ReadonlyArray<Message> {
    const maxTokens = options.maxTokenEstimate ?? DEFAULT_MAX_CONTEXT_TOKENS;
    const messages: Message[] = [];

    // 1. System prompt (always included)
    messages.push({ role: 'system', content: options.systemPrompt });

    // 2. Retrieved RAG context (if present)
    if (options.retrievedContext) {
      messages.push({
        role: 'system',
        content: `## Retrieved Context\n\n${options.retrievedContext}`,
      });
    }

    // 3. Tool results
    if (options.toolResults && options.toolResults.length > 0) {
      const toolBlock = options.toolResults
        .map((tr) => `### Tool: ${tr.toolName}\n${tr.result}`)
        .join('\n\n');
      messages.push({ role: 'system', content: `## Tool Results\n\n${toolBlock}` });
    }

    // 4. Conversation history — truncate from oldest if over budget
    const reservedTokens = this.estimateTokens(messages) + this.estimateTokenCount(options.userMessage) + 500;
    const historyBudget = maxTokens - reservedTokens;

    const truncatedHistory = this.truncateHistory(options.conversationHistory, historyBudget);
    messages.push(...truncatedHistory);

    // 5. Current user message
    messages.push({ role: 'user', content: options.userMessage });

    logger.info({
      totalMessages: messages.length,
      estimatedTokens: this.estimateTokens(messages),
    }, 'Context assembled');

    return messages;
  }

  /** Log which prompt version was used for a specific request. */
  logPromptUsage(template: PromptTemplate, requestId: string): void {
    logger.info({
      requestId,
      promptName: template.frontmatter.name,
      promptVersion: template.frontmatter.version,
      promptPath: template.filePath,
    }, 'Prompt version used');
  }

  private truncateHistory(
    history: ReadonlyArray<Message>,
    budgetTokens: number,
  ): ReadonlyArray<Message> {
    const result: Message[] = [];
    let tokenCount = 0;

    // Walk from newest to oldest, keep what fits
    for (let i = history.length - 1; i >= 0; i--) {
      const msg = history[i];
      if (!msg) continue;
      const msgTokens = this.estimateTokenCount(msg.content);
      if (tokenCount + msgTokens > budgetTokens) break;
      tokenCount += msgTokens;
      result.unshift(msg);
    }

    if (result.length < history.length) {
      logger.warn({
        original: history.length,
        kept: result.length,
        budgetTokens,
      }, 'Conversation history truncated');
    }

    return result;
  }

  private estimateTokens(messages: ReadonlyArray<Message>): number {
    return messages.reduce((sum, m) => sum + this.estimateTokenCount(m.content), 0);
  }

  private estimateTokenCount(text: string): number {
    return Math.ceil(text.length / CHARS_PER_TOKEN);
  }
}
