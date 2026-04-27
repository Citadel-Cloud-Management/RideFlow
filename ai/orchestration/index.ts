/**
 * Barrel exports for the orchestration layer.
 *
 * Usage:
 *   import { AgentExecutionRuntime, GovernanceEngine } from '../orchestration/index.js';
 */

// Config & types
export {
  AutonomyLevel,
  AUTONOMY_LABELS,
  DEFAULT_CONFIG,
  DEFAULT_SAFETY,
  DEFAULT_ROLES,
  RISK_LEVELS,
  TASK_PRIORITIES,
  PERMISSIONS,
  ROLE_NAMES,
  mergeConfig,
  orchestratorConfigSchema,
  type SafetyConfig,
  type RiskLevel,
  type TaskPriority,
  type Permission,
  type RoleName,
  type RoleDefinition,
  type OrchestratorConfig,
  type OrchestrationEvent,
  type OrchestrationEventType,
} from './config.js';

// Orchestrator
export {
  AgentOrchestrator,
  type PlanTask,
  type TaskPlan,
  type ExecutionResult,
  type ExecutionStatus,
  type ApprovalCallback,
  type AgentExecutor,
  type EventListener,
} from './orchestrator.js';

// Governance
export {
  GovernanceEngine,
  type AccessDecision,
  type BudgetStatus,
  type AuditEntry,
  type AuditListener,
} from './governance.js';

// Runtime
export {
  AgentExecutionRuntime,
  type RuntimeOptions,
  type AgentMemorySlot,
  type RuntimeEventListener,
} from './runtime.js';

// Workflows
export {
  WorkflowEngine,
  FLOW_PATTERNS,
  DEFAULT_RETRY,
  type FlowPattern,
  type RetryPolicy,
  type GraphNode,
  type TaskGraph,
  type NodeHandler,
  type WorkflowCheckpoint,
  type WorkflowResult,
  type WorkflowStatus,
} from './workflows.js';

// Validation
export {
  InputOutputValidator,
  VALIDATION_SEVERITIES,
  type ValidationSeverity,
  type ValidationIssue,
  type ValidationReport,
} from './validation.js';

// Tool registry
export {
  ToolRegistry,
  TOOL_CATEGORIES,
  type ToolCategory,
  type ToolConfig,
  type ToolUsageRecord,
  type ToolHandler,
  type ToolInvocationOptions,
  type ToolAccessChecker,
} from './tools-registry.js';
