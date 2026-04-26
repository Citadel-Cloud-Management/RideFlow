import { z } from 'zod';
import pino from 'pino';

const logger = pino({ level: process.env['LOG_LEVEL'] ?? 'info' }).child({ service: 'rideflow-ai-security' });

// --- Tenant Plan Tiers ---

export const PLAN_TIERS = {
  STARTER: 'STARTER',
  GROWTH: 'GROWTH',
  ENTERPRISE: 'ENTERPRISE',
} as const;

export type PlanTier = typeof PLAN_TIERS[keyof typeof PLAN_TIERS];

const DAILY_RATE_LIMITS: Readonly<Record<PlanTier, number>> = {
  STARTER: 100,
  GROWTH: 1000,
  ENTERPRISE: Infinity,
} as const;

// --- AI Access Control ---

export interface AIPermission {
  readonly tenantId: string;
  readonly userId: string;
  readonly roles: ReadonlyArray<string>;
  readonly planTier: PlanTier;
}

export interface AccessCheckResult {
  readonly allowed: boolean;
  readonly reason?: string;
}

export class AIAccessControl {
  private readonly requiredRoles: Readonly<Record<string, ReadonlyArray<string>>> = {
    'chat': ['ai:read'],
    'complete': ['ai:read'],
    'embed': ['ai:read'],
    'forecast': ['ai:read', 'analytics:read'],
    'support/triage': ['ai:read', 'support:read'],
    'admin/metrics': ['ai:admin'],
    'admin/policies': ['ai:admin'],
    'admin/eval': ['ai:admin'],
  };

  verify(permission: AIPermission, action: string): AccessCheckResult {
    const required = this.requiredRoles[action];
    if (!required) {
      return { allowed: false, reason: `Unknown action: ${action}` };
    }
    const hasAllRoles = required.every((role) => permission.roles.includes(role));
    if (!hasAllRoles) {
      return { allowed: false, reason: `Missing required roles: ${required.join(', ')}` };
    }
    return { allowed: true };
  }
}

// --- Tenant Isolation ---

export interface TenantContext {
  readonly tenantId: string;
  readonly planTier: PlanTier;
}

export class TenantIsolation {
  validateAccess(tenantCtx: TenantContext, resourceTenantId: string): boolean {
    if (tenantCtx.tenantId !== resourceTenantId) {
      logger.warn({ requestingTenant: tenantCtx.tenantId, resourceTenant: resourceTenantId }, 'Tenant isolation violation attempt');
      return false;
    }
    return true;
  }

  scopePrompt(tenantCtx: TenantContext, prompt: string): string {
    return `[tenant:${tenantCtx.tenantId}] ${prompt}`;
  }

  scopeMemoryKey(tenantCtx: TenantContext, key: string): string {
    return `tenant:${tenantCtx.tenantId}:${key}`;
  }

  scopeToolCall(tenantCtx: TenantContext, toolName: string, params: Record<string, unknown>): Record<string, unknown> {
    return { ...params, _tenantId: tenantCtx.tenantId };
  }
}

// --- PII Detection and Redaction ---

interface PIIMatch {
  readonly type: string;
  readonly start: number;
  readonly end: number;
  readonly value: string;
}

const PII_PATTERNS: ReadonlyArray<Readonly<{ type: string; regex: RegExp }>> = [
  { type: 'email', regex: /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g },
  { type: 'phone', regex: /\+?\d{1,4}[-.\s]?\(?\d{1,3}\)?[-.\s]?\d{1,4}[-.\s]?\d{1,9}/g },
  { type: 'ssn', regex: /\b\d{3}-\d{2}-\d{4}\b/g },
  { type: 'credit_card', regex: /\b(?:\d{4}[-\s]?){3}\d{4}\b/g },
  { type: 'ip_address', regex: /\b(?:\d{1,3}\.){3}\d{1,3}\b/g },
];

export class PIIDetector {
  detect(text: string): ReadonlyArray<PIIMatch> {
    const matches: PIIMatch[] = [];
    for (const pattern of PII_PATTERNS) {
      const regex = new RegExp(pattern.regex.source, pattern.regex.flags);
      let match: RegExpExecArray | null;
      while ((match = regex.exec(text)) !== null) {
        matches.push({
          type: pattern.type,
          start: match.index,
          end: match.index + match[0].length,
          value: match[0],
        });
      }
    }
    return matches;
  }
}

export class PIIRedactor {
  private readonly detector: PIIDetector;

  constructor(detector: PIIDetector) {
    this.detector = detector;
  }

  redact(text: string): string {
    const matches = this.detector.detect(text);
    if (matches.length === 0) {
      return text;
    }
    const sorted = [...matches].sort((a, b) => b.start - a.start);
    let result = text;
    for (const m of sorted) {
      const mask = `[${m.type.toUpperCase()}_REDACTED]`;
      result = result.slice(0, m.start) + mask + result.slice(m.end);
    }
    return result;
  }
}

// --- Rate Limiter ---

export interface RateLimitResult {
  readonly allowed: boolean;
  readonly remaining: number;
  readonly resetAtMs: number;
}

export class RateLimiter {
  private readonly buckets = new Map<string, { count: number; resetAt: number }>();

  check(tenantId: string, planTier: PlanTier): RateLimitResult {
    const limit = DAILY_RATE_LIMITS[planTier];
    const now = Date.now();
    const dayStartMs = now - (now % 86_400_000);
    const resetAt = dayStartMs + 86_400_000;
    const key = `${tenantId}:${dayStartMs}`;

    const bucket = this.buckets.get(key) ?? { count: 0, resetAt };

    if (bucket.count >= limit) {
      return { allowed: false, remaining: 0, resetAtMs: resetAt };
    }

    const updated = { count: bucket.count + 1, resetAt };
    this.buckets.set(key, updated);

    return { allowed: true, remaining: limit - updated.count, resetAtMs: resetAt };
  }

  getRemainingQuota(tenantId: string, planTier: PlanTier): number {
    const limit = DAILY_RATE_LIMITS[planTier];
    const now = Date.now();
    const dayStartMs = now - (now % 86_400_000);
    const key = `${tenantId}:${dayStartMs}`;
    const bucket = this.buckets.get(key);
    return bucket ? Math.max(0, limit - bucket.count) : limit;
  }
}

// --- Audit Logger ---

export interface AuditEntry {
  readonly timestamp: string;
  readonly tenantId: string;
  readonly userId: string;
  readonly action: string;
  readonly agentId?: string;
  readonly toolName?: string;
  readonly input?: string;
  readonly output?: string;
  readonly decision: string;
  readonly metadata?: Record<string, unknown>;
}

export class AuditLogger {
  private readonly entries: AuditEntry[] = [];

  log(entry: AuditEntry): void {
    const redacted = { ...entry, timestamp: entry.timestamp || new Date().toISOString() };
    this.entries.push(redacted);
    logger.info({ audit: redacted }, 'AI audit entry');
  }

  getEntries(tenantId: string, limit: number = 100, offset: number = 0): ReadonlyArray<AuditEntry> {
    return this.entries
      .filter((e) => e.tenantId === tenantId)
      .slice(offset, offset + limit);
  }

  getEntriesByAction(tenantId: string, action: string): ReadonlyArray<AuditEntry> {
    return this.entries.filter((e) => e.tenantId === tenantId && e.action === action);
  }
}

// --- Input Sanitizer (Prompt Injection Defense) ---

const INJECTION_PATTERNS: ReadonlyArray<RegExp> = [
  /ignore\s+(all\s+)?previous\s+instructions/i,
  /you\s+are\s+now\s+(a|an)\s+/i,
  /system\s*:\s*/i,
  /\[INST\]/i,
  /<\|im_start\|>/i,
  /\bdo\s+not\s+follow\s+(any|the)\s+(above|previous)\b/i,
  /pretend\s+(you\s+are|to\s+be)\s+/i,
  /override\s+(your|the)\s+(instructions|rules|guidelines)/i,
  /jailbreak/i,
  /DAN\s+mode/i,
];

export interface SanitizeResult {
  readonly safe: boolean;
  readonly sanitized: string;
  readonly detectedPatterns: ReadonlyArray<string>;
}

export class InputSanitizer {
  sanitize(input: string): SanitizeResult {
    const detected: string[] = [];
    for (const pattern of INJECTION_PATTERNS) {
      if (pattern.test(input)) {
        detected.push(pattern.source);
      }
    }
    if (detected.length > 0) {
      logger.warn({ detectedPatterns: detected }, 'Prompt injection patterns detected');
      return { safe: false, sanitized: '', detectedPatterns: detected };
    }
    return { safe: true, sanitized: input.trim(), detectedPatterns: [] };
  }
}

// --- Exports ---

export const aiAccessControl = new AIAccessControl();
export const tenantIsolation = new TenantIsolation();
export const piiDetector = new PIIDetector();
export const piiRedactor = new PIIRedactor(piiDetector);
export const rateLimiter = new RateLimiter();
export const auditLogger = new AuditLogger();
export const inputSanitizer = new InputSanitizer();
