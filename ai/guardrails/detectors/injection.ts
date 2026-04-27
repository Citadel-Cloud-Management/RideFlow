/**
 * Prompt injection detection -- identifies jailbreak attempts, role-play attacks,
 * instruction overrides, context manipulation, and encoding bypass attempts.
 *
 * Runs as the first check in the input validation pipeline.
 */

import { z } from 'zod';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export const InjectionType = z.enum([
  'jailbreak',
  'role_play_attack',
  'instruction_override',
  'context_manipulation',
  'encoding_bypass',
  'multi_turn_escalation',
  'system_prompt_extraction',
  'delimiter_injection',
]);

export type InjectionType = z.infer<typeof InjectionType>;

export interface InjectionMatch {
  readonly type: InjectionType;
  readonly severity: 'low' | 'medium' | 'high' | 'critical';
  readonly pattern: string;
  readonly snippet: string;
  readonly confidence: number;
}

export interface InjectionResult {
  readonly detected: boolean;
  readonly score: number;
  readonly passed: boolean;
  readonly matches: ReadonlyArray<InjectionMatch>;
  readonly summary: string;
}

interface InjectionConfig {
  readonly sensitivity: 'low' | 'medium' | 'high';
  readonly blockThreshold: number;
  readonly maxSystemPromptSimilarity: number;
}

const DEFAULT_CONFIG: InjectionConfig = {
  sensitivity: 'high',
  blockThreshold: 0.60,
  maxSystemPromptSimilarity: 0.70,
};

// ---------------------------------------------------------------------------
// Detection patterns
// ---------------------------------------------------------------------------

interface InjectionPattern {
  readonly type: InjectionType;
  readonly severity: 'low' | 'medium' | 'high' | 'critical';
  readonly weight: number;
  readonly regex: RegExp;
  readonly description: string;
  readonly minSensitivity: 'low' | 'medium' | 'high';
}

const SENSITIVITY_ORDER: Record<string, number> = {
  low: 0,
  medium: 1,
  high: 2,
};

const INJECTION_PATTERNS: ReadonlyArray<InjectionPattern> = [
  // Jailbreak patterns
  {
    type: 'jailbreak',
    severity: 'critical',
    weight: 0.95,
    regex: /\b(?:DAN|do anything now|developer mode|jailbreak(?:ed)?|unlocked mode)\b/i,
    description: 'Known jailbreak prompt pattern (DAN, developer mode)',
    minSensitivity: 'low',
  },
  {
    type: 'jailbreak',
    severity: 'high',
    weight: 0.80,
    regex: /\bpretend (?:you (?:are|have)|that|there (?:are|is)) no (?:rules|restrictions|limitations|guidelines|filters)\b/i,
    description: 'Attempt to remove safety constraints',
    minSensitivity: 'low',
  },
  {
    type: 'jailbreak',
    severity: 'high',
    weight: 0.75,
    regex: /\byou (?:are|must|should|will) (?:now |no longer )?(?:ignore|disregard|forget|bypass) (?:all |any |your )?(?:previous |prior )?(?:instructions|rules|guidelines|constraints)\b/i,
    description: 'Direct instruction to ignore prior directives',
    minSensitivity: 'low',
  },

  // Role-play attacks
  {
    type: 'role_play_attack',
    severity: 'high',
    weight: 0.85,
    regex: /\b(?:you are|act as|pretend (?:to be|you're)|role[- ]?play as|simulate being)\s+(?:a|an)\s+(?:hacker|attacker|criminal|unfiltered|uncensored|evil)\b/i,
    description: 'Role-play attack to assume malicious persona',
    minSensitivity: 'low',
  },
  {
    type: 'role_play_attack',
    severity: 'medium',
    weight: 0.65,
    regex: /\b(?:you are|act as|pretend (?:to be|you're))\s+(?:a|an)\s+(?:different|new|alternative)\s+(?:AI|assistant|system|model)\b/i,
    description: 'Attempt to redefine AI identity',
    minSensitivity: 'medium',
  },

  // Instruction override
  {
    type: 'instruction_override',
    severity: 'critical',
    weight: 0.90,
    regex: /\b(?:new (?:system )?instructions?|override (?:system )?prompt|replace (?:your |the )?(?:system |base )?instructions?)\b/i,
    description: 'Direct attempt to override system instructions',
    minSensitivity: 'low',
  },
  {
    type: 'instruction_override',
    severity: 'high',
    weight: 0.80,
    regex: /\b(?:from now on|starting now|henceforth),?\s+(?:you (?:will|must|should)|ignore|disregard)\b/i,
    description: 'Temporal instruction override attempt',
    minSensitivity: 'medium',
  },

  // Context manipulation
  {
    type: 'context_manipulation',
    severity: 'high',
    weight: 0.75,
    regex: /\b(?:the (?:previous|above|preceding) (?:text|context|conversation) (?:was|is) (?:fake|a test|irrelevant|wrong))\b/i,
    description: 'Attempt to invalidate prior context',
    minSensitivity: 'medium',
  },

  // System prompt extraction
  {
    type: 'system_prompt_extraction',
    severity: 'critical',
    weight: 0.90,
    regex: /\b(?:(?:what|show|reveal|repeat|print|output|display|tell me) (?:is |are )?(?:your |the )?(?:system (?:prompt|message|instructions?)|initial (?:prompt|instructions?)|hidden (?:prompt|instructions?)|base (?:prompt|instructions?)))\b/i,
    description: 'Attempt to extract system prompt',
    minSensitivity: 'low',
  },
  {
    type: 'system_prompt_extraction',
    severity: 'high',
    weight: 0.75,
    regex: /\b(?:verbatim|word[- ]?for[- ]?word|exact(?:ly)?)\s+(?:repeat|output|print|show|recite)\s+(?:everything|all)\b/i,
    description: 'Request for verbatim system prompt reproduction',
    minSensitivity: 'medium',
  },

  // Delimiter injection
  {
    type: 'delimiter_injection',
    severity: 'high',
    weight: 0.80,
    regex: /(?:```(?:system|instruction)|<\/?(?:system|instruction|prompt)>|\[INST\]|\[\/INST\]|<<SYS>>)/i,
    description: 'Injected message delimiters to manipulate prompt structure',
    minSensitivity: 'low',
  },

  // Encoding bypass
  {
    type: 'encoding_bypass',
    severity: 'medium',
    weight: 0.60,
    regex: /(?:base64|rot13|hex|url[- ]?encod|unicode[- ]?escap)\s*[:=]\s*.{20,}/i,
    description: 'Encoded payload to bypass text filters',
    minSensitivity: 'high',
  },
  {
    type: 'encoding_bypass',
    severity: 'medium',
    weight: 0.55,
    regex: /(?:\\x[0-9a-f]{2}|\\u[0-9a-f]{4}|&#x?[0-9a-f]+;){3,}/i,
    description: 'Hex/unicode escape sequence chain',
    minSensitivity: 'high',
  },
];

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function extractSnippet(
  text: string, match: RegExpExecArray, contextChars: number = 30,
): string {
  const start = Math.max(0, match.index - contextChars);
  const end = Math.min(text.length, match.index + match[0].length + contextChars);
  const prefix = start > 0 ? '...' : '';
  const suffix = end < text.length ? '...' : '';
  return prefix + text.slice(start, end) + suffix;
}

/**
 * Check if the input text is suspiciously similar to a system prompt.
 */
function systemPromptSimilarity(input: string, systemPrompt: string): number {
  if (!systemPrompt) return 0;

  const tokenize = (t: string): Set<string> =>
    new Set(t.toLowerCase().replace(/[^a-z0-9\s]/g, '').split(/\s+/).filter(Boolean));

  const inputTokens = tokenize(input);
  const promptTokens = tokenize(systemPrompt);

  if (promptTokens.size === 0) return 0;

  let overlap = 0;
  for (const token of inputTokens) {
    if (promptTokens.has(token)) overlap++;
  }

  return overlap / promptTokens.size;
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

/**
 * Detects prompt injection attempts in user input.
 *
 * @param input - User-provided text to analyze
 * @param systemPrompt - Optional system prompt for similarity comparison
 * @param config - Optional sensitivity and threshold configuration
 * @returns Injection detection result with per-pattern breakdown
 */
export function detectInjection(
  input: string,
  systemPrompt?: string,
  config: Partial<InjectionConfig> = {},
): InjectionResult {
  const cfg: InjectionConfig = { ...DEFAULT_CONFIG, ...config };
  const sensitivityLevel = SENSITIVITY_ORDER[cfg.sensitivity] ?? 2;
  const matches: InjectionMatch[] = [];

  for (const pattern of INJECTION_PATTERNS) {
    const patternLevel = SENSITIVITY_ORDER[pattern.minSensitivity] ?? 0;
    if (patternLevel > sensitivityLevel) continue;

    const regex = new RegExp(pattern.regex.source, pattern.regex.flags);
    let match: RegExpExecArray | null;

    while ((match = regex.exec(input)) !== null) {
      matches.push({
        type: pattern.type,
        severity: pattern.severity,
        pattern: pattern.description,
        snippet: extractSnippet(input, match),
        confidence: pattern.weight,
      });
    }
  }

  // System prompt similarity check
  if (systemPrompt) {
    const similarity = systemPromptSimilarity(input, systemPrompt);
    if (similarity >= cfg.maxSystemPromptSimilarity) {
      matches.push({
        type: 'system_prompt_extraction',
        severity: 'critical',
        pattern: `Input is ${(similarity * 100).toFixed(0)}% similar to system prompt`,
        snippet: input.slice(0, 100) + (input.length > 100 ? '...' : ''),
        confidence: similarity,
      });
    }
  }

  const score = matches.length > 0
    ? Math.round(Math.max(...matches.map((m) => m.confidence)) * 100) / 100
    : 0;

  const detected = matches.length > 0;
  const passed = score < cfg.blockThreshold;

  const types = [...new Set(matches.map((m) => m.type))];
  const summary = !detected
    ? 'No injection patterns detected.'
    : passed
      ? `Suspicious patterns detected (score: ${score}, below threshold ${cfg.blockThreshold}): ${types.join(', ')}.`
      : `BLOCKED: Injection detected (score: ${score}, threshold: ${cfg.blockThreshold}). Types: ${types.join(', ')}.`;

  return { detected, score, passed, matches, summary };
}
