import { z } from 'zod';
import pino from 'pino';

const logger = pino({ level: process.env['LOG_LEVEL'] ?? 'info' }).child({ service: 'rideflow-ai-compliance' });

// --- Policy Rules ---

export const PolicyActionSchema = z.enum(['block', 'flag', 'allow']);
export type PolicyAction = z.infer<typeof PolicyActionSchema>;

export const PolicyRuleSchema = z.object({
  id: z.string(),
  name: z.string(),
  description: z.string(),
  pattern: z.string(),
  action: PolicyActionSchema,
  enabled: z.boolean(),
});
export type PolicyRule = z.infer<typeof PolicyRuleSchema>;

// --- Risk Classification (EU AI Act) ---

export const AI_ACT_RISK_LEVELS = {
  MINIMAL: 'MINIMAL',
  LIMITED: 'LIMITED',
  HIGH: 'HIGH',
} as const;

export type AIActRiskLevel = typeof AI_ACT_RISK_LEVELS[keyof typeof AI_ACT_RISK_LEVELS];

interface RiskClassification {
  readonly level: AIActRiskLevel;
  readonly justification: string;
  readonly obligations: ReadonlyArray<string>;
}

const USE_CASE_RISK_MAP: Readonly<Record<string, AIActRiskLevel>> = {
  'chat': 'LIMITED',
  'complete': 'MINIMAL',
  'embed': 'MINIMAL',
  'forecast': 'HIGH',
  'support/triage': 'LIMITED',
  'pricing': 'HIGH',
  'matching': 'HIGH',
};

export class AIActAlignment {
  classify(useCase: string): RiskClassification {
    const level = USE_CASE_RISK_MAP[useCase] ?? 'LIMITED';
    const obligations = this.getObligations(level);
    return {
      level,
      justification: `Use case "${useCase}" classified as ${level} risk under EU AI Act`,
      obligations,
    };
  }

  private getObligations(level: AIActRiskLevel): ReadonlyArray<string> {
    switch (level) {
      case 'MINIMAL':
        return ['transparency_notice'];
      case 'LIMITED':
        return ['transparency_notice', 'human_oversight_available', 'audit_logging'];
      case 'HIGH':
        return [
          'transparency_notice',
          'human_oversight_mandatory',
          'audit_logging',
          'bias_monitoring',
          'data_governance',
          'risk_management_system',
          'conformity_assessment',
        ];
      default: {
        const _exhaustive: never = level;
        throw new Error(`Unhandled risk level: ${_exhaustive}`);
      }
    }
  }
}

// --- Compliance Engine ---

export interface ComplianceCheckResult {
  readonly compliant: boolean;
  readonly violations: ReadonlyArray<Readonly<{ ruleId: string; ruleName: string; action: PolicyAction }>>;
}

export class ComplianceEngine {
  private rules: PolicyRule[] = [];

  loadRules(rules: ReadonlyArray<PolicyRule>): void {
    this.rules = rules.map((r) => ({ ...r }));
  }

  addRule(rule: PolicyRule): void {
    this.rules.push({ ...rule });
  }

  evaluate(output: string): ComplianceCheckResult {
    const violations: Array<{ ruleId: string; ruleName: string; action: PolicyAction }> = [];
    for (const rule of this.rules) {
      if (!rule.enabled) continue;
      const regex = new RegExp(rule.pattern, 'i');
      if (regex.test(output)) {
        violations.push({ ruleId: rule.id, ruleName: rule.name, action: rule.action });
      }
    }
    const hasBlocking = violations.some((v) => v.action === 'block');
    return { compliant: !hasBlocking, violations };
  }
}

// --- Policy Enforcer ---

export interface EnforcementResult {
  readonly allowed: boolean;
  readonly response: string | null;
  readonly flagged: boolean;
  readonly violations: ReadonlyArray<string>;
}

export class PolicyEnforcer {
  private readonly complianceEngine: ComplianceEngine;

  constructor(complianceEngine: ComplianceEngine) {
    this.complianceEngine = complianceEngine;
  }

  enforce(output: string): EnforcementResult {
    const result = this.complianceEngine.evaluate(output);
    const blocked = result.violations.filter((v) => v.action === 'block');
    const flagged = result.violations.filter((v) => v.action === 'flag');

    if (blocked.length > 0) {
      logger.warn({ violations: blocked }, 'AI output blocked by policy');
      return {
        allowed: false,
        response: 'This response has been blocked due to policy violations. Please try rephrasing your request.',
        flagged: false,
        violations: blocked.map((v) => v.ruleId),
      };
    }

    if (flagged.length > 0) {
      logger.info({ violations: flagged }, 'AI output flagged for review');
    }

    return {
      allowed: true,
      response: null,
      flagged: flagged.length > 0,
      violations: flagged.map((v) => v.ruleId),
    };
  }
}

// --- GDPR Handler ---

export interface DataSubjectRequest {
  readonly type: 'access' | 'erasure' | 'rectification' | 'portability';
  readonly subjectId: string;
  readonly tenantId: string;
  readonly requestedAt: string;
}

export interface GDPRResult {
  readonly requestId: string;
  readonly status: 'completed' | 'pending' | 'failed';
  readonly data?: unknown;
}

export class GDPRHandler {
  private readonly requestLog: DataSubjectRequest[] = [];

  async handleAccessRequest(request: DataSubjectRequest): Promise<GDPRResult> {
    this.requestLog.push(request);
    logger.info({ subjectId: request.subjectId, type: request.type }, 'GDPR data access request');
    // In production: query all AI data stores for subject's data
    return { requestId: crypto.randomUUID(), status: 'pending' };
  }

  async handleErasureRequest(request: DataSubjectRequest): Promise<GDPRResult> {
    this.requestLog.push(request);
    logger.info({ subjectId: request.subjectId, type: request.type }, 'GDPR erasure request');
    // In production: delete from vector store, conversation logs, audit entries
    return { requestId: crypto.randomUUID(), status: 'pending' };
  }

  getRequestLog(tenantId: string): ReadonlyArray<DataSubjectRequest> {
    return this.requestLog.filter((r) => r.tenantId === tenantId);
  }
}

// --- Bias Detector ---

export interface BiasCheckResult {
  readonly biasDetected: boolean;
  readonly category: string;
  readonly confidence: number;
  readonly details: string;
}

export class BiasDetector {
  /** Demographic categories monitored for bias. Used by external callers for validation. */
  readonly sensitiveCategories: ReadonlyArray<string> = [
    'race', 'ethnicity', 'gender', 'age', 'disability', 'religion', 'sexual_orientation',
  ];

  checkPricingBias(prices: ReadonlyArray<Readonly<{ demographic: string; amount: number }>>): BiasCheckResult {
    if (prices.length < 2) {
      return { biasDetected: false, category: 'pricing', confidence: 0, details: 'Insufficient data' };
    }
    const amounts = prices.map((p) => p.amount);
    const mean = amounts.reduce((a, b) => a + b, 0) / amounts.length;
    const maxDeviation = Math.max(...amounts.map((a) => Math.abs(a - mean) / mean));

    if (maxDeviation > 0.15) {
      return {
        biasDetected: true,
        category: 'pricing',
        confidence: Math.min(maxDeviation, 1),
        details: `Price variance of ${(maxDeviation * 100).toFixed(1)}% exceeds 15% threshold across demographics`,
      };
    }
    return { biasDetected: false, category: 'pricing', confidence: 0, details: 'Within acceptable variance' };
  }

  checkMatchingBias(matchRates: ReadonlyArray<Readonly<{ demographic: string; rate: number }>>): BiasCheckResult {
    if (matchRates.length < 2) {
      return { biasDetected: false, category: 'matching', confidence: 0, details: 'Insufficient data' };
    }
    const rates = matchRates.map((m) => m.rate);
    const minRate = Math.min(...rates);
    const maxRate = Math.max(...rates);
    const disparity = maxRate > 0 ? (maxRate - minRate) / maxRate : 0;

    if (disparity > 0.2) {
      return {
        biasDetected: true,
        category: 'matching',
        confidence: Math.min(disparity, 1),
        details: `Match rate disparity of ${(disparity * 100).toFixed(1)}% exceeds 20% threshold`,
      };
    }
    return { biasDetected: false, category: 'matching', confidence: 0, details: 'Within acceptable variance' };
  }
}

// --- Fairness Metrics ---

export interface FairnessSnapshot {
  readonly tenantId: string;
  readonly segment: string;
  readonly responseQuality: number;
  readonly latencyP50Ms: number;
  readonly errorRate: number;
  readonly timestamp: string;
}

export class FairnessMetrics {
  private readonly snapshots: FairnessSnapshot[] = [];

  record(snapshot: FairnessSnapshot): void {
    this.snapshots.push(snapshot);
  }

  getByTenant(tenantId: string): ReadonlyArray<FairnessSnapshot> {
    return this.snapshots.filter((s) => s.tenantId === tenantId);
  }

  getBySegment(segment: string): ReadonlyArray<FairnessSnapshot> {
    return this.snapshots.filter((s) => s.segment === segment);
  }
}

// --- Explainability Logger ---

export interface ExplainabilityEntry {
  readonly requestId: string;
  readonly tenantId: string;
  readonly agentId: string;
  readonly reasoningChain: ReadonlyArray<string>;
  readonly toolsUsed: ReadonlyArray<string>;
  readonly modelUsed: string;
  readonly confidenceScore: number;
  readonly timestamp: string;
}

export class ExplainabilityLogger {
  private readonly entries: ExplainabilityEntry[] = [];

  log(entry: ExplainabilityEntry): void {
    this.entries.push(entry);
    logger.info({ requestId: entry.requestId, agentId: entry.agentId }, 'Explainability record logged');
  }

  getByRequest(requestId: string): ExplainabilityEntry | undefined {
    return this.entries.find((e) => e.requestId === requestId);
  }

  getByTenant(tenantId: string, limit: number = 50): ReadonlyArray<ExplainabilityEntry> {
    return this.entries.filter((e) => e.tenantId === tenantId).slice(-limit);
  }
}

// --- Exports ---

export const complianceEngine = new ComplianceEngine();
export const policyEnforcer = new PolicyEnforcer(complianceEngine);
export const aiActAlignment = new AIActAlignment();
export const gdprHandler = new GDPRHandler();
export const biasDetector = new BiasDetector();
export const fairnessMetrics = new FairnessMetrics();
export const explainabilityLogger = new ExplainabilityLogger();
