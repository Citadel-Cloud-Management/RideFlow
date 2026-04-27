/**
 * GovernanceEngine — policy enforcement, spending limits, approval workflows,
 * escalation rules, audit logging.
 *
 * Ported from citadel-saas-factory backbone/governance/rbac.py + policies/safety.
 */

import pino from 'pino';
import {
  type Permission,
  type RoleName,
  type RoleDefinition,
  type SafetyConfig,
  type RiskLevel,
  type OrchestrationEvent,
  DEFAULT_ROLES,
  DEFAULT_SAFETY,
  RISK_LEVELS,
} from './config.js';

const logger = pino({ name: 'governance' });

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface AccessDecision {
  readonly allowed: boolean;
  readonly role: RoleName;
  readonly resource: string;
  readonly action: Permission;
  readonly reason: string;
}

export interface BudgetStatus {
  readonly allowed: boolean;
  readonly reason: string;
  readonly tokenUsage: number;
  readonly toolCallUsage: number;
  readonly costUsage: number;
}

export interface AuditEntry {
  readonly timestamp: string;
  readonly tenantId: string;
  readonly agentId: string;
  readonly action: string;
  readonly resource: string;
  readonly decision: 'allowed' | 'denied';
  readonly reason: string;
  readonly metadata: Readonly<Record<string, unknown>>;
}

export type AuditListener = (entry: AuditEntry) => void;

// ---------------------------------------------------------------------------
// GovernanceEngine
// ---------------------------------------------------------------------------

export class GovernanceEngine {
  private readonly roles: Map<RoleName, RoleDefinition>;
  private readonly assignments: Map<string, RoleName> = new Map();
  private readonly safety: SafetyConfig;
  private readonly auditLog: AuditEntry[] = [];
  private readonly auditListeners: AuditListener[] = [];

  // Per-run budget tracking
  private readonly runTokens: Map<string, number> = new Map();
  private readonly runToolCalls: Map<string, number> = new Map();
  private readonly runCost: Map<string, number> = new Map();

  private killSwitch = false;

  constructor(safety: Partial<SafetyConfig> = {}) {
    this.safety = { ...DEFAULT_SAFETY, ...safety };
    this.roles = new Map(
      Object.entries(DEFAULT_ROLES) as ReadonlyArray<[RoleName, RoleDefinition]>,
    );
  }

  // -----------------------------------------------------------------------
  // RBAC
  // -----------------------------------------------------------------------

  /** Add or replace a role definition. */
  addRole(role: RoleDefinition): void {
    this.roles.set(role.name, role);
  }

  /** Assign a role to an agent (tenant-scoped via agentId convention). */
  assignRole(agentId: string, roleName: RoleName): void {
    if (!this.roles.has(roleName)) {
      throw new Error(`Role not found: ${roleName}`);
    }
    this.assignments.set(agentId, roleName);
    logger.info({ agentId, role: roleName }, 'Role assigned');
  }

  /** Check whether an agent may perform an action on a resource. */
  checkAccess(tenantId: string, agentId: string, resource: string, action: Permission): AccessDecision {
    const roleName = this.assignments.get(agentId) ?? 'observer';
    const role = this.roles.get(roleName);

    if (!role) {
      const decision: AccessDecision = { allowed: false, role: roleName, resource, action, reason: `Role not found: ${roleName}` };
      this.recordAudit(tenantId, agentId, action, resource, 'denied', decision.reason);
      return decision;
    }

    if (!role.permissions.has(action)) {
      const reason = `Permission '${action}' not in role '${roleName}'`;
      logger.warn({ agentId, role: roleName, resource, action }, 'Access denied');
      this.recordAudit(tenantId, agentId, action, resource, 'denied', reason);
      return { allowed: false, role: roleName, resource, action, reason };
    }

    this.recordAudit(tenantId, agentId, action, resource, 'allowed', '');
    return { allowed: true, role: roleName, resource, action, reason: '' };
  }

  /** Get the role assigned to an agent. */
  getAgentRole(agentId: string): RoleDefinition | undefined {
    const roleName = this.assignments.get(agentId);
    return roleName ? this.roles.get(roleName) : undefined;
  }

  // -----------------------------------------------------------------------
  // Budget / spending enforcement
  // -----------------------------------------------------------------------

  /** Check if a run is still within budget. */
  checkBudget(runId: string): BudgetStatus {
    const tokens = this.runTokens.get(runId) ?? 0;
    const toolCalls = this.runToolCalls.get(runId) ?? 0;
    const cost = this.runCost.get(runId) ?? 0;

    if (this.killSwitch) {
      return { allowed: false, reason: 'Kill switch is active', tokenUsage: tokens, toolCallUsage: toolCalls, costUsage: cost };
    }

    if (tokens >= this.safety.maxTokensPerRun) {
      return { allowed: false, reason: `Token limit exceeded (${tokens}/${this.safety.maxTokensPerRun})`, tokenUsage: tokens, toolCallUsage: toolCalls, costUsage: cost };
    }

    if (toolCalls >= this.safety.maxToolCallsPerRun) {
      return { allowed: false, reason: `Tool call limit exceeded (${toolCalls}/${this.safety.maxToolCallsPerRun})`, tokenUsage: tokens, toolCallUsage: toolCalls, costUsage: cost };
    }

    if (cost >= this.safety.maxCostUsdPerRun) {
      return { allowed: false, reason: `Cost limit exceeded ($${cost.toFixed(2)}/$${this.safety.maxCostUsdPerRun})`, tokenUsage: tokens, toolCallUsage: toolCalls, costUsage: cost };
    }

    return { allowed: true, reason: '', tokenUsage: tokens, toolCallUsage: toolCalls, costUsage: cost };
  }

  /** Record resource usage for a run. */
  recordUsage(runId: string, usage: { readonly tokens?: number; readonly toolCalls?: number; readonly costUsd?: number }): void {
    if (usage.tokens) {
      this.runTokens.set(runId, (this.runTokens.get(runId) ?? 0) + usage.tokens);
    }
    if (usage.toolCalls) {
      this.runToolCalls.set(runId, (this.runToolCalls.get(runId) ?? 0) + usage.toolCalls);
    }
    if (usage.costUsd) {
      this.runCost.set(runId, (this.runCost.get(runId) ?? 0) + usage.costUsd);
    }
  }

  /** Clear budget tracking for a completed run. */
  clearRunBudget(runId: string): void {
    this.runTokens.delete(runId);
    this.runToolCalls.delete(runId);
    this.runCost.delete(runId);
  }

  // -----------------------------------------------------------------------
  // Kill switch
  // -----------------------------------------------------------------------

  activateKillSwitch(): void {
    this.killSwitch = true;
    logger.warn('Governance kill switch activated');
  }

  deactivateKillSwitch(): void {
    this.killSwitch = false;
    logger.info('Governance kill switch deactivated');
  }

  get isKilled(): boolean {
    return this.killSwitch;
  }

  // -----------------------------------------------------------------------
  // Escalation
  // -----------------------------------------------------------------------

  /** Determine whether a task requires dual approval based on risk level. */
  requiresDualApproval(taskRisk: RiskLevel): boolean {
    const threshold = RISK_LEVELS.indexOf(this.safety.requireDualApprovalAboveRisk);
    const taskRiskIndex = RISK_LEVELS.indexOf(taskRisk);
    return taskRiskIndex >= threshold;
  }

  // -----------------------------------------------------------------------
  // Audit
  // -----------------------------------------------------------------------

  /** Subscribe to audit events. */
  onAudit(listener: AuditListener): void {
    this.auditListeners.push(listener);
  }

  /** Get the in-memory audit log (bounded by retention policy). */
  getAuditLog(tenantId?: string): ReadonlyArray<AuditEntry> {
    if (tenantId) {
      return this.auditLog.filter((e) => e.tenantId === tenantId);
    }
    return [...this.auditLog];
  }

  private recordAudit(
    tenantId: string,
    agentId: string,
    action: string,
    resource: string,
    decision: 'allowed' | 'denied',
    reason: string,
  ): void {
    const entry: AuditEntry = {
      timestamp: new Date().toISOString(),
      tenantId,
      agentId,
      action,
      resource,
      decision,
      reason,
      metadata: {},
    };
    this.auditLog.push(entry);

    for (const listener of this.auditListeners) {
      try {
        listener(entry);
      } catch {
        // Never let audit listener errors propagate
      }
    }
  }
}
