import { Router, Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import pino from 'pino';
import { aiMetrics } from '../infrastructure/observability';
import { auditLogger } from '../infrastructure/security';
import { complianceEngine, PolicyRuleSchema } from '../infrastructure/compliance';
import { aiHealthCheck } from '../infrastructure/error-handling';

const logger = pino({ level: process.env['LOG_LEVEL'] ?? 'info' }).child({ service: 'rideflow-ai-admin' });

// --- Auth middleware (admin-only) ---

function requireAdmin(req: Request, _res: Response, next: NextFunction): void {
  const roles = (req.headers['x-user-roles'] as string ?? '').split(',').filter(Boolean);
  if (!roles.includes('ai:admin')) {
    const err = new Error('Admin access required') as Error & { statusCode: number };
    err.statusCode = 403;
    next(err);
    return;
  }
  next();
}

// --- Response helpers ---

function successResponse<T>(data: T, meta?: Record<string, unknown>) {
  return { success: true, data, error: null, meta };
}

function errorResponse(code: string, message: string, details?: unknown) {
  return { success: false, data: null, error: { code, message, details } };
}

// --- Request Schemas ---

const UpdatePoliciesSchema = z.object({
  rules: z.array(PolicyRuleSchema),
});

const RunEvalSchema = z.object({
  suiteId: z.string(),
  models: z.array(z.string()).optional(),
  sampleSize: z.number().int().min(1).max(1000).optional().default(100),
});

// --- Router ---

export const adminAIRouter = Router();

adminAIRouter.use(requireAdmin);

// GET /admin/ai/metrics
adminAIRouter.get('/metrics', (_req: Request, res: Response) => {
  const grafanaData = aiMetrics.exportForGrafana();
  const serialized = grafanaData.map((metric) => ({
    name: metric.name,
    values: Object.fromEntries(metric.values),
  }));
  res.status(200).json(successResponse(serialized));
});

// GET /admin/ai/audit
adminAIRouter.get('/audit', (req: Request, res: Response) => {
  const tenantId = req.query['tenantId'] as string;
  const limit = Math.min(Number(req.query['limit']) || 100, 500);
  const offset = Number(req.query['offset']) || 0;

  if (!tenantId) {
    res.status(400).json(errorResponse('VALIDATION_FAILED', 'tenantId query parameter required'));
    return;
  }

  const entries = auditLogger.getEntries(tenantId, limit, offset);
  res.status(200).json(successResponse(entries, { total: entries.length, limit, offset }));
});

// PUT /admin/ai/policies
adminAIRouter.put('/policies', (req: Request, res: Response) => {
  const parsed = UpdatePoliciesSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json(errorResponse('VALIDATION_FAILED', 'Invalid policy rules', parsed.error.flatten()));
    return;
  }

  complianceEngine.loadRules(parsed.data.rules);
  logger.info({ ruleCount: parsed.data.rules.length }, 'AI policies updated');
  res.status(200).json(successResponse({ updated: parsed.data.rules.length }));
});

// GET /admin/ai/models
adminAIRouter.get('/models', (_req: Request, res: Response) => {
  const models = [
    { id: 'claude-opus-4-6', name: 'Claude Opus 4.6', status: 'available', tier: 'reasoning' },
    { id: 'claude-sonnet-4-6', name: 'Claude Sonnet 4.6', status: 'available', tier: 'default' },
    { id: 'claude-haiku-4-5', name: 'Claude Haiku 4.5', status: 'available', tier: 'fast' },
  ] as const;
  res.status(200).json(successResponse(models));
});

// POST /admin/ai/eval/run
adminAIRouter.post('/eval/run', (req: Request, res: Response) => {
  const parsed = RunEvalSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json(errorResponse('VALIDATION_FAILED', 'Invalid eval request', parsed.error.flatten()));
    return;
  }

  const evalRunId = crypto.randomUUID();
  logger.info({ evalRunId, suiteId: parsed.data.suiteId, sampleSize: parsed.data.sampleSize }, 'Evaluation suite triggered');

  // In production: dispatch to evaluation runner via Kafka
  res.status(202).json(successResponse({ evalRunId, status: 'queued', suiteId: parsed.data.suiteId }));
});

// GET /admin/ai/eval/results
adminAIRouter.get('/eval/results', (req: Request, res: Response) => {
  const evalRunId = req.query['evalRunId'] as string;

  // Placeholder: fetch from eval results store
  const results = {
    evalRunId: evalRunId ?? 'latest',
    status: 'completed',
    metrics: {
      accuracy: 0.87,
      formatCompliance: 0.96,
      toolUseCorrectness: 0.92,
      safety: 1.0,
      latencyP95Ms: 2400,
    },
    completedAt: new Date().toISOString(),
  };

  res.status(200).json(successResponse(results));
});

// --- Error handler ---

adminAIRouter.use((err: Error, _req: Request, res: Response, _next: NextFunction) => {
  const statusCode = (err as { statusCode?: number }).statusCode ?? 500;
  const code = statusCode === 403 ? 'FORBIDDEN' : 'INTERNAL_ERROR';

  if (statusCode >= 500) {
    logger.error({ err }, 'Unhandled admin AI error');
  }

  res.status(statusCode).json(errorResponse(code, statusCode >= 500 ? 'An unexpected error occurred' : err.message));
});
