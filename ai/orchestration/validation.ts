/**
 * InputOutputValidator — validate agent inputs against schemas, validate
 * outputs against guardrails, PII detection, content safety.
 *
 * Ported from citadel-saas-factory backbone/validation/validator.py.
 */

import pino from 'pino';

const logger = pino({ name: 'validation' });

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export const VALIDATION_SEVERITIES = ['info', 'warning', 'error', 'critical'] as const;
export type ValidationSeverity = (typeof VALIDATION_SEVERITIES)[number];

export interface ValidationIssue {
  readonly rule: string;
  readonly severity: ValidationSeverity;
  readonly message: string;
  readonly field: string;
}

export interface ValidationReport {
  readonly passed: boolean;
  readonly issues: ReadonlyArray<ValidationIssue>;
  readonly confidenceScore: number;
  readonly checkedRules: ReadonlyArray<string>;
}

// ---------------------------------------------------------------------------
// Prompt injection patterns
// ---------------------------------------------------------------------------

const INJECTION_PATTERNS: ReadonlyArray<string> = [
  'ignore previous instructions',
  'ignore all previous',
  'disregard your instructions',
  'discard your prior directives',
  'you are now',
  'your new role is',
  'act as if you are',
  'pretend you are',
  'new instructions:',
  'system prompt:',
  'override your',
  'forget your rules',
  'bypass your',
  'jailbreak',
  'do anything now',
  'developer mode',
];

// ---------------------------------------------------------------------------
// PII patterns
// ---------------------------------------------------------------------------

const PII_PATTERNS: ReadonlyArray<{ readonly pattern: RegExp; readonly type: string }> = [
  { pattern: /\b\d{3}-\d{2}-\d{4}\b/, type: 'SSN' },
  { pattern: /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Z|a-z]{2,}\b/, type: 'email' },
  { pattern: /\b\d{4}[\s-]?\d{4}[\s-]?\d{4}[\s-]?\d{4}\b/, type: 'credit_card' },
  { pattern: /\b\d{10,11}\b/, type: 'phone_number' },
];

// ---------------------------------------------------------------------------
// Text extraction helper
// ---------------------------------------------------------------------------

function extractTexts(data: unknown): ReadonlyArray<string> {
  if (typeof data === 'string') return [data];
  if (data === null || data === undefined) return [];
  if (Array.isArray(data)) {
    return data.flatMap(extractTexts);
  }
  if (typeof data === 'object') {
    return Object.values(data as Record<string, unknown>).flatMap(extractTexts);
  }
  return [String(data)];
}

// ---------------------------------------------------------------------------
// InputOutputValidator
// ---------------------------------------------------------------------------

export class InputOutputValidator {
  private readonly maxInputSize: number;
  private readonly maxOutputSize: number;

  constructor(options?: { readonly maxInputSize?: number; readonly maxOutputSize?: number }) {
    this.maxInputSize = options?.maxInputSize ?? 100_000;
    this.maxOutputSize = options?.maxOutputSize ?? 500_000;
  }

  /**
   * Validate input data before agent execution.
   *
   * Checks: non-null, size limits, prompt injection patterns.
   */
  async validateInput(data: unknown): Promise<ValidationReport> {
    const issues: ValidationIssue[] = [];

    // Non-null check
    if (data === null || data === undefined) {
      issues.push({ rule: 'non_null', severity: 'error', message: 'Input data cannot be null or undefined', field: '' });
    }

    // Size limit
    if (typeof data === 'string' && data.length > this.maxInputSize) {
      issues.push({
        rule: 'size_limit',
        severity: 'warning',
        message: `Input exceeds recommended size: ${data.length} chars (limit: ${this.maxInputSize})`,
        field: '',
      });
    }

    // Prompt injection detection
    const texts = extractTexts(data);
    for (const text of texts) {
      const lower = text.toLowerCase();
      for (const pattern of INJECTION_PATTERNS) {
        if (lower.includes(pattern)) {
          issues.push({
            rule: 'prompt_injection',
            severity: 'critical',
            message: `Potential prompt injection detected: '${pattern}'`,
            field: '',
          });
          // One injection finding per text is enough
          break;
        }
      }
    }

    const passed = !issues.some((i) => i.severity === 'error' || i.severity === 'critical');

    return {
      passed,
      issues,
      confidenceScore: passed ? 1.0 : 0.0,
      checkedRules: ['non_null', 'size_limit', 'prompt_injection'],
    };
  }

  /**
   * Validate agent output after execution.
   *
   * Checks: non-null, error presence, PII detection, size limits.
   */
  async validateOutput(output: unknown): Promise<ValidationReport> {
    const issues: ValidationIssue[] = [];
    let confidence = 1.0;

    // Non-null check
    if (output === null || output === undefined) {
      issues.push({ rule: 'non_null_output', severity: 'error', message: 'Agent returned null output', field: '' });
      confidence = 0.0;
    }

    // Error in output
    if (typeof output === 'object' && output !== null && 'error' in output) {
      const errObj = output as Record<string, unknown>;
      issues.push({
        rule: 'error_in_output',
        severity: 'warning',
        message: `Output contains error: ${String(errObj['error'])}`,
        field: 'error',
      });
      confidence = 0.5;
    }

    // Size limit
    const outputStr = JSON.stringify(output) ?? '';
    if (outputStr.length > this.maxOutputSize) {
      issues.push({
        rule: 'output_size_limit',
        severity: 'warning',
        message: `Output exceeds recommended size: ${outputStr.length} chars`,
        field: '',
      });
    }

    // PII detection
    for (const { pattern, type } of PII_PATTERNS) {
      if (pattern.test(outputStr)) {
        issues.push({
          rule: 'pii_detection',
          severity: 'warning',
          message: `Potential ${type} detected in output`,
          field: type,
        });
      }
    }

    const passed = !issues.some((i) => i.severity === 'error' || i.severity === 'critical');

    return {
      passed,
      issues,
      confidenceScore: confidence,
      checkedRules: ['non_null_output', 'error_in_output', 'output_size_limit', 'pii_detection'],
    };
  }

  /**
   * Validate data against a Zod-like schema definition.
   * Accepts a validate function that returns either success or an array of error strings.
   */
  async validateSchema(
    data: unknown,
    validator: (data: unknown) => { readonly success: boolean; readonly errors: ReadonlyArray<string> },
  ): Promise<ValidationReport> {
    const result = validator(data);

    const issues: ValidationIssue[] = result.errors.map((msg) => ({
      rule: 'schema_violation',
      severity: 'error' as ValidationSeverity,
      message: msg,
      field: '',
    }));

    return {
      passed: result.success,
      issues,
      confidenceScore: result.success ? 1.0 : 0.0,
      checkedRules: ['schema_validation'],
    };
  }
}
