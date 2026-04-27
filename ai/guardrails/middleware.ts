/**
 * Express middleware that wraps AI endpoints with guardrail validation.
 *
 * Intercepts requests to AI-powered endpoints, runs input through the
 * guardrail pipeline, validates LLM output, and blocks unsafe content.
 */

import type { Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import {
  GuardrailValidator,
  createValidator,
  type TenantPlan,
  type Environment,
  type AuditLogger,
  type AuditEntry,
} from './validator.js';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface GuardrailMiddlewareOptions {
  readonly environment: Environment;
  readonly auditLogger?: AuditLogger;
  readonly extractTenantId: (req: Request) => string;
  readonly extractTenantPlan: (req: Request) => TenantPlan;
  readonly extractRequestId: (req: Request) => string;
  readonly systemPrompt?: string;
  readonly onBlock?: (req: Request, entry: BlockEvent) => void;
}

export interface BlockEvent {
  readonly tenantId: string;
  readonly requestId: string;
  readonly stage: 'input' | 'output';
  readonly reasons: ReadonlyArray<string>;
  readonly timestamp: string;
}

interface GuardrailRequestContext {
  readonly validator: GuardrailValidator;
  readonly tenantId: string;
  readonly requestId: string;
}

// Extend Express Request to carry guardrail context
declare global {
  namespace Express {
    interface Request {
      guardrails?: GuardrailRequestContext;
    }
  }
}

// ---------------------------------------------------------------------------
// Request body schema
// ---------------------------------------------------------------------------

const AiRequestBodySchema = z.object({
  input: z.string().min(1, 'Input is required'),
  references: z.array(z.string()).optional().default([]),
  context: z.record(z.unknown()).optional(),
});

// ---------------------------------------------------------------------------
// Default extractors
// ---------------------------------------------------------------------------

const defaultOptions: Partial<GuardrailMiddlewareOptions> = {
  environment: 'production',
  extractTenantId: (req: Request) => {
    const tenantId = req.headers['x-tenant-id'] as string | undefined;
    return tenantId ?? 'unknown';
  },
  extractTenantPlan: (_req: Request) => 'professional' as TenantPlan,
  extractRequestId: (req: Request) => {
    const requestId = req.headers['x-request-id'] as string | undefined;
    return requestId ?? crypto.randomUUID();
  },
};

// ---------------------------------------------------------------------------
// Console audit logger (default)
// ---------------------------------------------------------------------------

class ConsoleAuditLogger implements AuditLogger {
  logBlock(entry: AuditEntry): void {
    console.error(JSON.stringify({
      level: 'warn',
      event: 'guardrail_block',
      ...entry,
    }));
  }

  logPass(entry: AuditEntry): void {
    console.log(JSON.stringify({
      level: 'info',
      event: 'guardrail_pass',
      tenantId: entry.tenantId,
      requestId: entry.requestId,
      stage: entry.stage,
    }));
  }
}

// ---------------------------------------------------------------------------
// Middleware: Input validation
// ---------------------------------------------------------------------------

/**
 * Creates Express middleware that validates AI request input through guardrails.
 *
 * Attaches a GuardrailValidator to `req.guardrails` for use by downstream
 * handlers that need to validate LLM output.
 *
 * Usage:
 * ```ts
 * app.post('/api/v1/ai/chat', guardrailInput(options), chatHandler);
 * ```
 */
export function guardrailInput(
  options: Partial<GuardrailMiddlewareOptions> = {},
): (req: Request, res: Response, next: NextFunction) => void {
  const opts = { ...defaultOptions, ...options } as GuardrailMiddlewareOptions;
  const auditLogger = opts.auditLogger ?? new ConsoleAuditLogger();

  return (req: Request, res: Response, next: NextFunction): void => {
    try {
      // Extract tenant context
      const tenantId = opts.extractTenantId(req);
      const tenantPlan = opts.extractTenantPlan(req);
      const requestId = opts.extractRequestId(req);

      // Create validator for this tenant
      const validator = createValidator(tenantId, tenantPlan, opts.environment, auditLogger);

      // Parse and validate request body
      const parseResult = AiRequestBodySchema.safeParse(req.body);
      if (!parseResult.success) {
        res.status(400).json({
          success: false,
          data: null,
          error: {
            code: 'VALIDATION_FAILED',
            message: 'Invalid AI request body',
            details: parseResult.error.flatten(),
          },
        });
        return;
      }

      const { input } = parseResult.data;

      // Run input validation
      const inputResult = validator.validateInput(input, requestId, opts.systemPrompt);

      if (inputResult.blocked) {
        const blockEvent: BlockEvent = {
          tenantId,
          requestId,
          stage: 'input',
          reasons: inputResult.reasons,
          timestamp: new Date().toISOString(),
        };

        opts.onBlock?.(req, blockEvent);

        res.status(422).json({
          success: false,
          data: null,
          error: {
            code: 'GUARDRAIL_BLOCKED',
            message: 'Your request was blocked by our content safety system.',
            details: {
              stage: 'input',
              reasons: inputResult.reasons.map((r) =>
                // Sanitize reason messages -- do not leak detector internals
                r.includes('Injection') ? 'Potentially unsafe input detected.'
                  : r.includes('Toxic') ? 'Content policy violation detected.'
                    : 'Input validation failed.',
              ),
            },
          },
        });
        return;
      }

      // Replace input with sanitized version (PII redacted)
      req.body.input = inputResult.sanitizedInput;

      // Attach context for downstream output validation
      req.guardrails = { validator, tenantId, requestId };

      next();
    } catch (error) {
      // Guardrail errors should not crash the request in fail-open mode
      if (opts.environment === 'development') {
        console.error('Guardrail input middleware error:', error);
        next();
        return;
      }
      // In production, fail closed
      res.status(500).json({
        success: false,
        data: null,
        error: {
          code: 'INTERNAL_ERROR',
          message: 'An error occurred during content safety validation.',
        },
      });
    }
  };
}

// ---------------------------------------------------------------------------
// Middleware: Output validation
// ---------------------------------------------------------------------------

/**
 * Validates LLM output through guardrails before sending the response.
 *
 * Call this after generating the LLM response. Expects `req.guardrails`
 * to be set by the `guardrailInput` middleware.
 *
 * @param output - The raw LLM output to validate
 * @param references - Source documents used for hallucination checking
 * @param req - Express request with guardrail context
 * @returns Validated and sanitized output, or a blocked response message
 */
export function validateAiOutput(
  output: string,
  references: ReadonlyArray<string>,
  req: Request,
): { output: string; blocked: boolean; reasons: ReadonlyArray<string> } {
  const ctx = req.guardrails;

  if (!ctx) {
    // No guardrail context -- pass through (should not happen in normal flow)
    return { output, blocked: false, reasons: [] };
  }

  const result = ctx.validator.validateOutput(output, references, ctx.requestId);

  if (result.blocked) {
    return {
      output: 'The response was blocked by our safety system. Please try rephrasing your question.',
      blocked: true,
      reasons: result.reasons,
    };
  }

  return {
    output: result.sanitizedOutput,
    blocked: false,
    reasons: result.reasons,
  };
}
