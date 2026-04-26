import { Router, Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import pino from 'pino';
import { aiAccessControl, rateLimiter, inputSanitizer, auditLogger, tenantIsolation } from '../infrastructure/security';
import { aiTracer, aiMetrics, AILogger } from '../infrastructure/observability';
import { concurrencyLimiter } from '../infrastructure/scaling';
import { policyEnforcer } from '../infrastructure/compliance';
import { aiErrorHandler, retryStrategy, aiHealthCheck } from '../infrastructure/error-handling';
import { aiEventBus, createAIEvent, AI_EVENT_TYPES } from '../infrastructure/event-bus';
import type { AIPermission, TenantContext, PlanTier } from '../infrastructure/security';

const logger = pino({ level: process.env['LOG_LEVEL'] ?? 'info' }).child({ service: 'rideflow-ai-gateway' });

// --- Request Schemas ---

const ChatRequestSchema = z.object({
  messages: z.array(z.object({
    role: z.enum(['user', 'assistant', 'system']),
    content: z.string().min(1).max(10_000),
  })).min(1),
  model: z.string().optional(),
  stream: z.boolean().optional().default(false),
  agentId: z.string().optional(),
  taskId: z.string().optional(),
});

const CompleteRequestSchema = z.object({
  prompt: z.string().min(1).max(10_000),
  model: z.string().optional(),
  maxTokens: z.number().int().min(1).max(4096).optional().default(1024),
});

const EmbedRequestSchema = z.object({
  texts: z.array(z.string().min(1).max(8192)).min(1).max(100),
  model: z.string().optional(),
});

const ForecastRequestSchema = z.object({
  region: z.string(),
  timeRange: z.object({
    start: z.string().datetime(),
    end: z.string().datetime(),
  }),
  features: z.array(z.string()).optional(),
});

const SupportTriageRequestSchema = z.object({
  message: z.string().min(1).max(5000),
  userId: z.string(),
  context: z.record(z.unknown()).optional(),
});

// --- Middleware: Extract tenant + auth ---

interface AuthenticatedRequest extends Request {
  tenantCtx: TenantContext;
  permission: AIPermission;
  requestId: string;
}

function requireAuth(req: Request, _res: Response, next: NextFunction): void {
  const tenantId = req.headers['x-tenant-id'] as string;
  const userId = req.headers['x-user-id'] as string;
  const roles = (req.headers['x-user-roles'] as string ?? '').split(',').filter(Boolean);
  const planTier = (req.headers['x-plan-tier'] as string ?? 'STARTER') as PlanTier;
  const requestId = (req.headers['x-request-id'] as string) ?? crypto.randomUUID();

  if (!tenantId || !userId) {
    next(new AuthError('Missing required headers: x-tenant-id, x-user-id'));
    return;
  }

  const authReq = req as AuthenticatedRequest;
  authReq.tenantCtx = { tenantId, planTier };
  authReq.permission = { tenantId, userId, roles, planTier };
  authReq.requestId = requestId;
  next();
}

class AuthError extends Error {
  readonly statusCode = 401;
  constructor(message: string) {
    super(message);
    this.name = 'AuthError';
  }
}

class ValidationError extends Error {
  readonly statusCode = 400;
  readonly details: unknown;
  constructor(message: string, details: unknown) {
    super(message);
    this.name = 'ValidationError';
    this.details = details;
  }
}

class RateLimitError extends Error {
  readonly statusCode = 429;
  constructor(message: string) {
    super(message);
    this.name = 'RateLimitError';
  }
}

// --- Middleware: Rate limit ---

function enforceRateLimit(req: Request, _res: Response, next: NextFunction): void {
  const authReq = req as AuthenticatedRequest;
  const result = rateLimiter.check(authReq.tenantCtx.tenantId, authReq.tenantCtx.planTier);
  if (!result.allowed) {
    next(new RateLimitError(`Rate limit exceeded. Resets at ${new Date(result.resetAtMs).toISOString()}`));
    return;
  }
  next();
}

// --- Middleware: Access check ---

function checkAccess(action: string) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    const authReq = req as AuthenticatedRequest;
    const result = aiAccessControl.verify(authReq.permission, action);
    if (!result.allowed) {
      next(new AuthError(result.reason ?? 'Access denied'));
      return;
    }
    next();
  };
}

// --- Validate body helper ---

function validateBody<T>(schema: z.ZodSchema<T>, body: unknown): T {
  const result = schema.safeParse(body);
  if (!result.success) {
    throw new ValidationError('Request validation failed', result.error.flatten());
  }
  return result.data;
}

// --- Response envelope ---

function successResponse<T>(data: T, meta?: Record<string, unknown>) {
  return { success: true, data, error: null, meta };
}

function errorResponse(code: string, message: string, details?: unknown) {
  return { success: false, data: null, error: { code, message, details } };
}

// --- Router ---

export const aiGatewayRouter = Router();

aiGatewayRouter.use(requireAuth);
aiGatewayRouter.use(enforceRateLimit);

// POST /chat
aiGatewayRouter.post('/chat', checkAccess('chat'), async (req: Request, res: Response, next: NextFunction) => {
  const authReq = req as AuthenticatedRequest;
  const start = Date.now();
  try {
    const body = validateBody(ChatRequestSchema, req.body);
    const lastMessage = body.messages[body.messages.length - 1];
    if (lastMessage) {
      const sanitized = inputSanitizer.sanitize(lastMessage.content);
      if (!sanitized.safe) {
        res.status(400).json(errorResponse('PROMPT_INJECTION_DETECTED', 'Input blocked by safety filter'));
        return;
      }
    }

    await aiEventBus.publish(createAIEvent(AI_EVENT_TYPES.REQUEST_RECEIVED, authReq.tenantCtx.tenantId, { endpoint: 'chat', messageCount: body.messages.length }, { agentId: body.agentId, taskId: body.taskId }));

    // Placeholder: core layer handles actual LLM call
    const responseData = { message: 'Chat response placeholder', model: body.model ?? 'claude-sonnet-4-6' };

    const enforcement = policyEnforcer.enforce(responseData.message);
    if (!enforcement.allowed) {
      res.status(422).json(errorResponse('POLICY_VIOLATION', enforcement.response ?? 'Response blocked'));
      return;
    }

    aiMetrics.recordLatency('chat', authReq.tenantCtx.tenantId, Date.now() - start);
    res.status(200).json(successResponse(responseData));
  } catch (err) {
    next(err);
  }
});

// POST /complete
aiGatewayRouter.post('/complete', checkAccess('complete'), async (req: Request, res: Response, next: NextFunction) => {
  const authReq = req as AuthenticatedRequest;
  try {
    const body = validateBody(CompleteRequestSchema, req.body);
    const sanitized = inputSanitizer.sanitize(body.prompt);
    if (!sanitized.safe) {
      res.status(400).json(errorResponse('PROMPT_INJECTION_DETECTED', 'Input blocked by safety filter'));
      return;
    }

    await aiEventBus.publish(createAIEvent(AI_EVENT_TYPES.REQUEST_RECEIVED, authReq.tenantCtx.tenantId, { endpoint: 'complete' }));

    const responseData = { completion: 'Completion placeholder', model: body.model ?? 'claude-sonnet-4-6', tokensUsed: 0 };
    res.status(200).json(successResponse(responseData));
  } catch (err) {
    next(err);
  }
});

// POST /embed
aiGatewayRouter.post('/embed', checkAccess('embed'), async (req: Request, res: Response, next: NextFunction) => {
  const authReq = req as AuthenticatedRequest;
  try {
    const body = validateBody(EmbedRequestSchema, req.body);

    await aiEventBus.publish(createAIEvent(AI_EVENT_TYPES.REQUEST_RECEIVED, authReq.tenantCtx.tenantId, { endpoint: 'embed', textCount: body.texts.length }));

    const responseData = { embeddings: body.texts.map(() => []), model: body.model ?? 'embed-v1' };
    res.status(200).json(successResponse(responseData));
  } catch (err) {
    next(err);
  }
});

// POST /forecast
aiGatewayRouter.post('/forecast', checkAccess('forecast'), async (req: Request, res: Response, next: NextFunction) => {
  const authReq = req as AuthenticatedRequest;
  try {
    const body = validateBody(ForecastRequestSchema, req.body);

    await aiEventBus.publish(createAIEvent(AI_EVENT_TYPES.REQUEST_RECEIVED, authReq.tenantCtx.tenantId, { endpoint: 'forecast', region: body.region }));

    const responseData = { region: body.region, predictions: [], confidence: 0, timeRange: body.timeRange };
    res.status(200).json(successResponse(responseData));
  } catch (err) {
    next(err);
  }
});

// POST /support/triage
aiGatewayRouter.post('/support/triage', checkAccess('support/triage'), async (req: Request, res: Response, next: NextFunction) => {
  const authReq = req as AuthenticatedRequest;
  try {
    const body = validateBody(SupportTriageRequestSchema, req.body);
    const sanitized = inputSanitizer.sanitize(body.message);
    if (!sanitized.safe) {
      res.status(400).json(errorResponse('PROMPT_INJECTION_DETECTED', 'Input blocked by safety filter'));
      return;
    }

    await aiEventBus.publish(createAIEvent(AI_EVENT_TYPES.REQUEST_RECEIVED, authReq.tenantCtx.tenantId, { endpoint: 'support/triage' }));

    const responseData = { category: 'general', priority: 'medium', suggestedActions: [], confidence: 0 };
    res.status(200).json(successResponse(responseData));
  } catch (err) {
    next(err);
  }
});

// GET /agents/:agentId/status
aiGatewayRouter.get('/agents/:agentId/status', checkAccess('chat'), (req: Request, res: Response) => {
  const authReq = req as AuthenticatedRequest;
  const { agentId } = req.params;
  res.status(200).json(successResponse({ agentId, tenantId: authReq.tenantCtx.tenantId, status: 'idle', startedAt: null, taskId: null }));
});

// POST /agents/:agentId/cancel
aiGatewayRouter.post('/agents/:agentId/cancel', checkAccess('chat'), (req: Request, res: Response) => {
  const authReq = req as AuthenticatedRequest;
  const { agentId } = req.params;
  auditLogger.log({ timestamp: new Date().toISOString(), tenantId: authReq.tenantCtx.tenantId, userId: authReq.permission.userId, action: 'agent.cancel', agentId, decision: 'cancelled' });
  res.status(200).json(successResponse({ agentId, cancelled: true }));
});

// GET /health
aiGatewayRouter.get('/health', async (_req: Request, res: Response) => {
  const health = await aiHealthCheck.evaluate();
  const statusCode = health.status === 'healthy' ? 200 : health.status === 'degraded' ? 200 : 503;
  res.status(statusCode).json(health);
});

// --- Error handler for AI routes ---

aiGatewayRouter.use((err: Error, _req: Request, res: Response, _next: NextFunction) => {
  const statusCode = (err as { statusCode?: number }).statusCode ?? 500;
  const code = statusCode === 401 ? 'UNAUTHORIZED' : statusCode === 400 ? 'VALIDATION_FAILED' : statusCode === 429 ? 'RATE_LIMITED' : 'INTERNAL_ERROR';

  if (statusCode >= 500) {
    logger.error({ err }, 'Unhandled AI gateway error');
  }

  res.status(statusCode).json(errorResponse(code, statusCode >= 500 ? 'An unexpected error occurred' : err.message, (err as { details?: unknown }).details));
});
