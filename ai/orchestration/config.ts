/**
 * Agent system configuration — autonomy levels, safety guardrails, role-based access.
 *
 * Ported from citadel-saas-factory backbone/config.yaml.
 */

import { z } from 'zod';

// ---------------------------------------------------------------------------
// Autonomy levels
// ---------------------------------------------------------------------------

export const AutonomyLevel = {
  ASSISTANT: 0,
  SUGGEST: 1,
  LOW_RISK: 2,
  APPROVAL_GATE: 3,
  AUTONOMOUS: 4,
  CLOSED_LOOP: 5,
} as const;

export type AutonomyLevel = (typeof AutonomyLevel)[keyof typeof AutonomyLevel];

export const AUTONOMY_LABELS: Readonly<Record<AutonomyLevel, string>> = {
  [AutonomyLevel.ASSISTANT]: 'assistant',
  [AutonomyLevel.SUGGEST]: 'suggest',
  [AutonomyLevel.LOW_RISK]: 'low_risk',
  [AutonomyLevel.APPROVAL_GATE]: 'approval_gate',
  [AutonomyLevel.AUTONOMOUS]: 'autonomous',
  [AutonomyLevel.CLOSED_LOOP]: 'closed_loop',
};

// ---------------------------------------------------------------------------
// Safety guardrails
// ---------------------------------------------------------------------------

export interface SafetyConfig {
  readonly maxTokensPerRun: number;
  readonly maxToolCallsPerRun: number;
  readonly maxCostUsdPerRun: number;
  readonly minConfidenceThreshold: number;
  readonly killSwitchEnabled: boolean;
  readonly requireDualApprovalAboveRisk: RiskLevel;
}

export const DEFAULT_SAFETY: SafetyConfig = {
  maxTokensPerRun: 500_000,
  maxToolCallsPerRun: 100,
  maxCostUsdPerRun: 10.0,
  minConfidenceThreshold: 0.7,
  killSwitchEnabled: true,
  requireDualApprovalAboveRisk: 'high',
};

// ---------------------------------------------------------------------------
// Risk levels
// ---------------------------------------------------------------------------

export const RISK_LEVELS = ['none', 'low', 'medium', 'high', 'critical'] as const;
export type RiskLevel = (typeof RISK_LEVELS)[number];

// ---------------------------------------------------------------------------
// Task priority
// ---------------------------------------------------------------------------

export const TASK_PRIORITIES = ['critical', 'high', 'medium', 'low'] as const;
export type TaskPriority = (typeof TASK_PRIORITIES)[number];

// ---------------------------------------------------------------------------
// Roles & permissions
// ---------------------------------------------------------------------------

export const PERMISSIONS = ['read', 'write', 'execute', 'approve', 'admin'] as const;
export type Permission = (typeof PERMISSIONS)[number];

export const ROLE_NAMES = ['observer', 'worker', 'operator', 'supervisor', 'admin'] as const;
export type RoleName = (typeof ROLE_NAMES)[number];

export interface RoleDefinition {
  readonly name: RoleName;
  readonly permissions: ReadonlySet<Permission>;
  readonly maxAutonomyLevel: AutonomyLevel;
  readonly description: string;
}

export const DEFAULT_ROLES: Readonly<Record<RoleName, RoleDefinition>> = {
  observer: {
    name: 'observer',
    permissions: new Set(['read']),
    maxAutonomyLevel: AutonomyLevel.ASSISTANT,
    description: 'Read-only access, no execution',
  },
  worker: {
    name: 'worker',
    permissions: new Set(['read', 'execute']),
    maxAutonomyLevel: AutonomyLevel.LOW_RISK,
    description: 'Can read and execute low-risk tasks',
  },
  operator: {
    name: 'operator',
    permissions: new Set(['read', 'write', 'execute']),
    maxAutonomyLevel: AutonomyLevel.APPROVAL_GATE,
    description: 'Can read, write, and execute with approval gates',
  },
  supervisor: {
    name: 'supervisor',
    permissions: new Set(['read', 'write', 'execute', 'approve']),
    maxAutonomyLevel: AutonomyLevel.AUTONOMOUS,
    description: 'Full operational access with approval authority',
  },
  admin: {
    name: 'admin',
    permissions: new Set(['read', 'write', 'execute', 'approve', 'admin']),
    maxAutonomyLevel: AutonomyLevel.CLOSED_LOOP,
    description: 'Unrestricted access',
  },
};

// ---------------------------------------------------------------------------
// Orchestrator config
// ---------------------------------------------------------------------------

export interface OrchestratorConfig {
  readonly autonomyLevel: AutonomyLevel;
  readonly maxConcurrentTasks: number;
  readonly defaultTimeoutSeconds: number;
  readonly safety: SafetyConfig;
  readonly defaultRole: RoleName;
  readonly maxRetries: number;
  readonly toolDefaultRateLimitPerMinute: number;
  readonly toolDefaultTimeoutSeconds: number;
  readonly auditRetentionDays: number;
}

export const DEFAULT_CONFIG: OrchestratorConfig = {
  autonomyLevel: AutonomyLevel.APPROVAL_GATE,
  maxConcurrentTasks: 5,
  defaultTimeoutSeconds: 300,
  safety: DEFAULT_SAFETY,
  defaultRole: 'worker',
  maxRetries: 3,
  toolDefaultRateLimitPerMinute: 60,
  toolDefaultTimeoutSeconds: 30,
  auditRetentionDays: 90,
};

// ---------------------------------------------------------------------------
// Zod schema for runtime validation of config overrides
// ---------------------------------------------------------------------------

export const orchestratorConfigSchema = z.object({
  autonomyLevel: z.number().min(0).max(5).optional(),
  maxConcurrentTasks: z.number().int().min(1).max(50).optional(),
  defaultTimeoutSeconds: z.number().int().min(10).max(3600).optional(),
  safety: z.object({
    maxTokensPerRun: z.number().int().min(1000).optional(),
    maxToolCallsPerRun: z.number().int().min(1).optional(),
    maxCostUsdPerRun: z.number().min(0.01).optional(),
    minConfidenceThreshold: z.number().min(0).max(1).optional(),
    killSwitchEnabled: z.boolean().optional(),
    requireDualApprovalAboveRisk: z.enum(RISK_LEVELS).optional(),
  }).optional(),
  defaultRole: z.enum(ROLE_NAMES).optional(),
  maxRetries: z.number().int().min(0).max(10).optional(),
}).strict();

/**
 * Merge partial overrides into the default config immutably.
 */
export function mergeConfig(
  overrides: Partial<OrchestratorConfig>,
): OrchestratorConfig {
  return {
    ...DEFAULT_CONFIG,
    ...overrides,
    safety: {
      ...DEFAULT_SAFETY,
      ...overrides.safety,
    },
  };
}

// ---------------------------------------------------------------------------
// Event types emitted by the orchestration layer
// ---------------------------------------------------------------------------

export type OrchestrationEventType =
  | 'run:created'
  | 'run:planning'
  | 'run:executing'
  | 'run:completed'
  | 'run:failed'
  | 'run:cancelled'
  | 'task:started'
  | 'task:completed'
  | 'task:failed'
  | 'governance:access_denied'
  | 'governance:budget_exceeded'
  | 'governance:kill_switch'
  | 'validation:input_rejected'
  | 'validation:output_flagged'
  | 'tool:invoked'
  | 'tool:rate_limited'
  | 'workflow:step_completed'
  | 'workflow:checkpoint';

export interface OrchestrationEvent {
  readonly type: OrchestrationEventType;
  readonly tenantId: string;
  readonly runId: string;
  readonly timestamp: string;
  readonly payload: Readonly<Record<string, unknown>>;
}
