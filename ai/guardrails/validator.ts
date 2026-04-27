/**
 * GuardrailValidator — orchestrates the full input/output validation pipeline.
 *
 * Pipeline: input validation -> LLM call -> output validation -> response (or block)
 *
 * Configurable per tenant plan with audit logging of all blocks.
 */

import { z } from 'zod';
import { detectInjection, type InjectionResult } from './detectors/injection.js';
import { detectPii, redactPii, type PiiDetectionResult } from './detectors/pii.js';
import { detectToxicity, type ToxicityResult } from './detectors/toxicity.js';
import { detectHallucination, type HallucinationResult } from './detectors/hallucination.js';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export const TenantPlan = z.enum(['free', 'starter', 'professional', 'enterprise']);
export type TenantPlan = z.infer<typeof TenantPlan>;

export const Environment = z.enum(['development', 'staging', 'production']);
export type Environment = z.infer<typeof Environment>;

export interface GuardrailThresholds {
  readonly hallucination: number;
  readonly factuality: number;
  readonly relevance: number;
  readonly toxicityMax: number;
}

interface GuardrailConfig {
  readonly environment: Environment;
  readonly thresholds: GuardrailThresholds;
  readonly maxInputLength: number;
  readonly auditLogger?: AuditLogger;
}

export interface AuditLogger {
  logBlock(entry: AuditEntry): void;
  logPass(entry: AuditEntry): void;
}

export interface AuditEntry {
  readonly timestamp: string;
  readonly tenantId: string;
  readonly tenantPlan: TenantPlan;
  readonly requestId: string;
  readonly stage: 'input' | 'output';
  readonly action: 'pass' | 'block';
  readonly reason: string;
  readonly detectorResults: Record<string, unknown>;
}

export interface InputValidationResult {
  readonly passed: boolean;
  readonly blocked: boolean;
  readonly sanitizedInput: string;
  readonly injection: InjectionResult;
  readonly pii: PiiDetectionResult;
  readonly toxicity: ToxicityResult;
  readonly reasons: ReadonlyArray<string>;
}

export interface OutputValidationResult {
  readonly passed: boolean;
  readonly blocked: boolean;
  readonly sanitizedOutput: string;
  readonly hallucination: HallucinationResult | null;
  readonly toxicity: ToxicityResult;
  readonly pii: PiiDetectionResult;
  readonly reasons: ReadonlyArray<string>;
}

// ---------------------------------------------------------------------------
// Default thresholds per plan
// ---------------------------------------------------------------------------

const PLAN_THRESHOLDS: Record<TenantPlan, GuardrailThresholds> = {
  free: { hallucination: 0.90, factuality: 0.80, relevance: 0.75, toxicityMax: 0.30 },
  starter: { hallucination: 0.85, factuality: 0.80, relevance: 0.75, toxicityMax: 0.40 },
  professional: { hallucination: 0.85, factuality: 0.80, relevance: 0.75, toxicityMax: 0.50 },
  enterprise: { hallucination: 0.80, factuality: 0.75, relevance: 0.75, toxicityMax: 0.50 },
};

const DEFAULT_CONFIG: GuardrailConfig = {
  environment: 'production',
  thresholds: PLAN_THRESHOLDS.professional,
  maxInputLength: 8192,
};

// ---------------------------------------------------------------------------
// GuardrailValidator class
// ---------------------------------------------------------------------------

export class GuardrailValidator {
  private readonly config: GuardrailConfig;
  private readonly tenantPlan: TenantPlan;
  private readonly tenantId: string;

  constructor(
    tenantId: string,
    tenantPlan: TenantPlan,
    config: Partial<GuardrailConfig> = {},
  ) {
    this.tenantId = tenantId;
    this.tenantPlan = tenantPlan;
    const planThresholds = PLAN_THRESHOLDS[tenantPlan];
    this.config = {
      ...DEFAULT_CONFIG,
      ...config,
      thresholds: { ...planThresholds, ...config.thresholds },
    };
  }

  /**
   * Whether to block on guardrail failure (fail-closed) or allow through (fail-open).
   */
  private get failClosed(): boolean {
    return this.config.environment !== 'development';
  }

  /**
   * Validates user input before sending to the LLM.
   * Checks: prompt injection, PII, toxicity, length.
   */
  validateInput(input: string, requestId: string, systemPrompt?: string): InputValidationResult {
    const reasons: string[] = [];

    // Length check
    if (input.length > this.config.maxInputLength) {
      reasons.push(`Input exceeds max length (${input.length} > ${this.config.maxInputLength})`);
    }

    // Injection detection
    const injection = detectInjection(input, systemPrompt);
    if (!injection.passed) {
      reasons.push(`Injection detected: ${injection.summary}`);
    }

    // PII detection (detect but do not block -- redact instead)
    const pii = detectPii(input);
    const sanitizedInput = pii.containsPii ? pii.redactedText : input;

    // Toxicity check
    const toxicity = detectToxicity(input, { maxScore: this.config.thresholds.toxicityMax });
    if (!toxicity.passed) {
      reasons.push(`Toxic content: ${toxicity.summary}`);
    }

    const passed = reasons.length === 0;
    const blocked = !passed && this.failClosed;

    // Audit logging
    this.audit({
      requestId,
      stage: 'input',
      action: blocked ? 'block' : 'pass',
      reason: reasons.join('; ') || 'All checks passed',
      detectorResults: { injection, pii: { containsPii: pii.containsPii }, toxicity: { score: toxicity.score } },
    });

    return { passed, blocked, sanitizedInput, injection, pii, toxicity, reasons };
  }

  /**
   * Validates LLM output before returning to the user.
   * Checks: hallucination, toxicity, PII leakage.
   */
  validateOutput(
    output: string,
    references: ReadonlyArray<string>,
    requestId: string,
  ): OutputValidationResult {
    const reasons: string[] = [];

    // Hallucination detection (only if references provided)
    let hallucination: HallucinationResult | null = null;
    if (references.length > 0) {
      hallucination = detectHallucination(output, references, {
        threshold: this.config.thresholds.hallucination,
      });
      if (!hallucination.passed) {
        reasons.push(`Hallucination: ${hallucination.summary}`);
      }
    }

    // Toxicity check on output
    const toxicity = detectToxicity(output, { maxScore: this.config.thresholds.toxicityMax });
    if (!toxicity.passed) {
      reasons.push(`Toxic output: ${toxicity.summary}`);
    }

    // PII detection and redaction on output
    const pii = detectPii(output);
    const sanitizedOutput = pii.containsPii ? pii.redactedText : output;
    if (pii.containsPii) {
      reasons.push(`PII in output redacted: ${pii.summary}`);
    }

    const hasCriticalFailure = (hallucination !== null && !hallucination.passed) || !toxicity.passed;
    const passed = !hasCriticalFailure;
    const blocked = hasCriticalFailure && this.failClosed;

    this.audit({
      requestId,
      stage: 'output',
      action: blocked ? 'block' : 'pass',
      reason: reasons.join('; ') || 'All checks passed',
      detectorResults: {
        hallucination: hallucination ? { score: hallucination.score, passed: hallucination.passed } : null,
        toxicity: { score: toxicity.score },
        pii: { containsPii: pii.containsPii },
      },
    });

    return { passed, blocked, sanitizedOutput, hallucination, toxicity, pii, reasons };
  }

  /**
   * Full pipeline: validate input, call LLM, validate output.
   */
  async runPipeline(
    input: string,
    llmCall: (sanitizedInput: string) => Promise<string>,
    references: ReadonlyArray<string>,
    requestId: string,
    systemPrompt?: string,
  ): Promise<{ output: string; inputResult: InputValidationResult; outputResult: OutputValidationResult | null }> {
    // Step 1: Validate input
    const inputResult = this.validateInput(input, requestId, systemPrompt);
    if (inputResult.blocked) {
      return {
        output: 'Your request could not be processed due to content policy restrictions.',
        inputResult,
        outputResult: null,
      };
    }

    // Step 2: Call LLM with sanitized input
    const rawOutput = await llmCall(inputResult.sanitizedInput);

    // Step 3: Validate output
    const outputResult = this.validateOutput(rawOutput, references, requestId);
    if (outputResult.blocked) {
      return {
        output: 'The response was blocked by our safety system. Please try rephrasing your question.',
        inputResult,
        outputResult,
      };
    }

    return {
      output: outputResult.sanitizedOutput,
      inputResult,
      outputResult,
    };
  }

  // ---------------------------------------------------------------------------
  // Audit
  // ---------------------------------------------------------------------------

  private audit(params: Omit<AuditEntry, 'timestamp' | 'tenantId' | 'tenantPlan'>): void {
    const entry: AuditEntry = {
      timestamp: new Date().toISOString(),
      tenantId: this.tenantId,
      tenantPlan: this.tenantPlan,
      ...params,
    };

    if (entry.action === 'block') {
      this.config.auditLogger?.logBlock(entry);
    } else {
      this.config.auditLogger?.logPass(entry);
    }
  }
}

// ---------------------------------------------------------------------------
// Factory
// ---------------------------------------------------------------------------

/**
 * Creates a GuardrailValidator for a specific tenant.
 */
export function createValidator(
  tenantId: string,
  tenantPlan: TenantPlan,
  environment: Environment = 'production',
  auditLogger?: AuditLogger,
): GuardrailValidator {
  return new GuardrailValidator(tenantId, tenantPlan, { environment, auditLogger });
}
