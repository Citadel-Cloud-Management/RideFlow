/**
 * Context-Aware Agent Loader
 *
 * Classifies user intent and changed files to determine relevant domain(s),
 * then loads only matching agents (1-3) instead of all 71.
 * Reduces context consumption by 60-70%.
 */

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parse as parseYaml } from 'yaml';

// ===========================================
// TYPES
// ===========================================

export type Domain =
  | 'executive'
  | 'engineering'
  | 'frontend'
  | 'devops'
  | 'security'
  | 'qa'
  | 'data'
  | 'finance';

export interface AgentDefinition {
  readonly id: string;
  readonly domain: Domain;
  readonly role: string;
  readonly model: string;
  readonly enabled: boolean;
  readonly entrypoint: string;
  readonly skills_required?: readonly string[];
  readonly mcp_required?: readonly string[];
}

export interface TaskContext {
  readonly intent: string;
  readonly domains: readonly Domain[];
  readonly files: readonly string[];
  readonly confidence: Record<Domain, number>;
}

export interface LoadedContext {
  readonly agents: readonly AgentDefinition[];
  readonly rules: readonly string[];
  readonly skills: readonly string[];
  readonly tokenEstimate: number;
}

// ===========================================
// DOMAIN CLASSIFICATION
// ===========================================

const FILE_PATH_PATTERNS: Record<Domain, readonly RegExp[]> = {
  engineering: [
    /backend\/services\//,
    /src\/services\//,
    /src\/routes\//,
    /src\/controllers\//,
    /src\/repositories\//,
    /packages\/shared/,
  ],
  frontend: [
    /apps\/web-app\//,
    /apps\/mobile-app\//,
    /\.tsx$/,
    /\.jsx$/,
    /src\/components\//,
    /src\/pages\//,
    /src\/stores?\//,
  ],
  devops: [
    /infrastructure\//,
    /terraform\//,
    /helm\//,
    /kubernetes\//,
    /\.github\/workflows\//,
    /Dockerfile/,
    /docker-compose/,
  ],
  security: [
    /middleware\/auth/,
    /security\//,
    /encryption\//,
    /\.env/,
    /secrets/,
  ],
  qa: [
    /\.test\./,
    /\.spec\./,
    /\.e2e\./,
    /tests\//,
    /evals\//,
    /vitest\.config/,
    /jest\.config/,
    /playwright\.config/,
  ],
  data: [
    /prisma\//,
    /schema\.prisma/,
    /migrations?\//,
    /database\//,
  ],
  finance: [
    /payment/,
    /billing/,
    /subscription/,
    /fraud/,
    /driver-finance/,
  ],
  executive: [
    /\.claude\/agents\/executive/,
    /docs\/adr\//,
  ],
};

const KEYWORD_PATTERNS: Record<Domain, readonly RegExp[]> = {
  engineering: [/api/i, /service/i, /endpoint/i, /route/i, /middleware/i, /kafka/i, /event/i],
  frontend: [/component/i, /react/i, /ui/i, /page/i, /css/i, /tailwind/i, /zustand/i],
  devops: [/deploy/i, /k8s/i, /kubernetes/i, /terraform/i, /helm/i, /ci\/cd/i, /docker/i, /pipeline/i],
  security: [/security/i, /auth/i, /jwt/i, /csrf/i, /xss/i, /injection/i, /vulnerability/i, /secret/i],
  qa: [/test/i, /coverage/i, /e2e/i, /playwright/i, /vitest/i, /jest/i, /eval/i, /benchmark/i],
  data: [/database/i, /prisma/i, /migration/i, /schema/i, /query/i, /index/i, /sql/i],
  finance: [/payment/i, /refund/i, /billing/i, /subscription/i, /fraud/i, /stripe/i, /payout/i],
  executive: [/architecture/i, /decision/i, /strategy/i, /roadmap/i, /adr/i],
};

const DOMAIN_RULES: Record<Domain, readonly string[]> = {
  engineering: ['architecture.md', 'code-quality.md', 'error-handling.md'],
  frontend: ['frontend.md', 'accessibility.md'],
  devops: ['devops.md', 'monitoring.md'],
  security: ['security.md', 'secrets.md'],
  qa: ['testing.md', 'review.md'],
  data: ['database.md'],
  finance: ['api-design.md'],
  executive: ['documentation.md'],
};

const DOMAIN_SKILLS: Record<Domain, readonly string[]> = {
  engineering: ['api-patterns.md', 'event-patterns.md', 'cache-patterns.md'],
  frontend: ['frontend-patterns.md'],
  devops: ['deployment-patterns.md', 'monitoring-patterns.md'],
  security: ['security-patterns.md', 'auth-patterns.md'],
  qa: ['testing-patterns.md'],
  data: ['db-patterns.md'],
  finance: ['api-patterns.md'],
  executive: [],
};

// ===========================================
// CLASSIFIER
// ===========================================

/**
 * Classify a user message and set of changed files into relevant domains.
 * Returns scored domains sorted by confidence.
 */
export function classifyTask(
  userMessage: string,
  changedFiles: readonly string[] = []
): TaskContext {
  const scores: Record<Domain, number> = {
    executive: 0,
    engineering: 0,
    frontend: 0,
    devops: 0,
    security: 0,
    qa: 0,
    data: 0,
    finance: 0,
  };

  // Score from file paths (weighted 2x — high signal)
  for (const file of changedFiles) {
    for (const [domain, patterns] of Object.entries(FILE_PATH_PATTERNS)) {
      for (const pattern of patterns) {
        if (pattern.test(file)) {
          scores[domain as Domain] += 2;
        }
      }
    }
  }

  // Score from keywords in user message (weighted 1x)
  for (const [domain, patterns] of Object.entries(KEYWORD_PATTERNS)) {
    for (const pattern of patterns) {
      if (pattern.test(userMessage)) {
        scores[domain as Domain] += 1;
      }
    }
  }

  // Determine top domains (score > 0, max 3)
  const rankedDomains = (Object.entries(scores) as [Domain, number][])
    .filter(([, score]) => score > 0)
    .sort(([, a], [, b]) => b - a)
    .slice(0, 3)
    .map(([domain]) => domain);

  // Default to engineering if no domain matched
  const domains = rankedDomains.length > 0 ? rankedDomains : ['engineering' as Domain];

  return {
    intent: userMessage,
    domains,
    files: changedFiles,
    confidence: scores,
  };
}

// ===========================================
// AGENT LOADER
// ===========================================

/**
 * Load only the agents, rules, and skills relevant to the classified task.
 */
export function loadContextForTask(
  ctx: TaskContext,
  registryPath: string = '.claude/agents/_registry.yaml'
): LoadedContext {
  // Load and parse registry
  const registryContent = readFileSync(registryPath, 'utf-8');
  const registry = parseYaml(registryContent) as { agents: AgentDefinition[] };

  // Filter agents by domain
  const matchedAgents = registry.agents
    .filter((a) => a.enabled && ctx.domains.includes(a.domain as Domain))
    .slice(0, 5); // Max 5 agents per task

  // Always include supervisor for multi-domain tasks
  if (ctx.domains.length > 1) {
    const supervisor = registry.agents.find((a) => a.id === 'supervisor');
    if (supervisor && !matchedAgents.find((a) => a.id === 'supervisor')) {
      matchedAgents.unshift(supervisor);
    }
  }

  // Collect relevant rules (deduplicated)
  const ruleSet = new Set<string>();
  for (const domain of ctx.domains) {
    const rules = DOMAIN_RULES[domain] ?? [];
    for (const rule of rules) {
      ruleSet.add(rule);
    }
  }
  // Always include naming and git rules
  ruleSet.add('naming.md');
  ruleSet.add('git.md');

  // Collect relevant skills (deduplicated)
  const skillSet = new Set<string>();
  for (const domain of ctx.domains) {
    const skills = DOMAIN_SKILLS[domain] ?? [];
    for (const skill of skills) {
      skillSet.add(skill);
    }
  }

  // Estimate token usage (~4 tokens per word, ~10 words per line)
  const agentTokens = matchedAgents.length * 200; // ~200 tokens per agent def
  const ruleTokens = ruleSet.size * 500; // ~500 tokens per rule file
  const skillTokens = skillSet.size * 800; // ~800 tokens per skill file

  return {
    agents: matchedAgents,
    rules: [...ruleSet],
    skills: [...skillSet],
    tokenEstimate: agentTokens + ruleTokens + skillTokens,
  };
}

// ===========================================
// SUMMARY
// ===========================================

/**
 * Produce a human-readable summary of what was loaded and why.
 */
export function summarizeLoadedContext(loaded: LoadedContext, ctx: TaskContext): string {
  const domainStr = ctx.domains.join(', ');
  const agentNames = loaded.agents.map((a) => a.id).join(', ');
  return [
    `Domains: ${domainStr}`,
    `Agents (${loaded.agents.length}): ${agentNames}`,
    `Rules (${loaded.rules.length}): ${loaded.rules.join(', ')}`,
    `Skills (${loaded.skills.length}): ${loaded.skills.join(', ')}`,
    `Est. tokens: ~${loaded.tokenEstimate}`,
  ].join('\n');
}
