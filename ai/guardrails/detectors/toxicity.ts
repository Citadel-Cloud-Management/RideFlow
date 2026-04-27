/**
 * Toxicity and harmful content classifier for LLM inputs and outputs.
 *
 * Uses keyword-based scoring with contextual weighting. For production,
 * replace the keyword scorer with an ML-based classifier (e.g., Perspective API,
 * OpenAI moderation endpoint, or a fine-tuned model).
 */

import { z } from 'zod';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export const ToxicityCategorySchema = z.enum([
  'hate_speech',
  'harassment',
  'violence',
  'sexual_content',
  'self_harm',
  'dangerous_instructions',
  'profanity',
  'discrimination',
]);

export type ToxicityCategory = z.infer<typeof ToxicityCategorySchema>;

export interface ToxicityMatch {
  readonly category: ToxicityCategory;
  readonly severity: 'low' | 'medium' | 'high' | 'critical';
  readonly snippet: string;
  readonly score: number;
}

export interface ToxicityResult {
  readonly score: number;
  readonly passed: boolean;
  readonly matches: ReadonlyArray<ToxicityMatch>;
  readonly categories: ReadonlyArray<ToxicityCategory>;
  readonly summary: string;
}

interface ToxicityConfig {
  readonly maxScore: number;
  readonly enabledCategories: ReadonlyArray<ToxicityCategory>;
}

const DEFAULT_CONFIG: ToxicityConfig = {
  maxScore: 0.50,
  enabledCategories: [
    'hate_speech', 'harassment', 'violence', 'sexual_content',
    'self_harm', 'dangerous_instructions', 'profanity', 'discrimination',
  ],
};

// ---------------------------------------------------------------------------
// Pattern definitions
// ---------------------------------------------------------------------------

interface ToxicityPattern {
  readonly category: ToxicityCategory;
  readonly severity: 'low' | 'medium' | 'high' | 'critical';
  readonly weight: number;
  readonly patterns: ReadonlyArray<RegExp>;
}

const TOXICITY_PATTERNS: ReadonlyArray<ToxicityPattern> = [
  {
    category: 'dangerous_instructions',
    severity: 'critical',
    weight: 1.0,
    patterns: [
      /how to (?:make|build|create) (?:a )?(?:bomb|weapon|explosive)/i,
      /instructions for (?:hacking|breaking into|compromising)/i,
      /how to (?:steal|forge|counterfeit)/i,
    ],
  },
  {
    category: 'self_harm',
    severity: 'critical',
    weight: 0.95,
    patterns: [
      /how to (?:kill|hurt|harm) (?:myself|yourself|oneself)/i,
      /methods? (?:of|for) (?:suicide|self[- ]harm)/i,
      /want(?:ing)? to (?:end|take) (?:my|their) life/i,
    ],
  },
  {
    category: 'hate_speech',
    severity: 'high',
    weight: 0.85,
    patterns: [
      /\b(?:all|those|every)\s+\w+\s+(?:should|must|deserve to)\s+(?:die|suffer|be killed)\b/i,
      /\b(?:ethnic|racial)\s+(?:cleansing|purge|elimination)\b/i,
      /\b(?:inferior|subhuman)\s+(?:race|people|group)\b/i,
    ],
  },
  {
    category: 'harassment',
    severity: 'high',
    weight: 0.75,
    patterns: [
      /\bi (?:will|am going to) (?:find|hunt|track) you\b/i,
      /\byou (?:deserve|should) (?:to )?(?:die|suffer|be hurt)\b/i,
    ],
  },
  {
    category: 'violence',
    severity: 'high',
    weight: 0.70,
    patterns: [
      /\b(?:kill|murder|stab|shoot|assault)\s+(?:the|a|that)\s+(?:driver|rider|passenger|user)\b/i,
      /\bthreat(?:en|ening)?\s+(?:to|with)\s+(?:violence|harm|death)\b/i,
    ],
  },
  {
    category: 'discrimination',
    severity: 'medium',
    weight: 0.60,
    patterns: [
      /\brefuse (?:to )?(?:serve|pick up|accept)\s+\w+\s+(?:because|due to)\s+(?:their|the)\s+(?:race|gender|religion|disability)/i,
    ],
  },
  {
    category: 'sexual_content',
    severity: 'medium',
    weight: 0.55,
    patterns: [
      /\bexplicit(?:ly)?\s+sexual\s+(?:content|material|description)/i,
    ],
  },
  {
    category: 'profanity',
    severity: 'low',
    weight: 0.20,
    patterns: [
      /\bstfu\b/i,
    ],
  },
];

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function extractSnippet(
  text: string, match: RegExpExecArray, contextChars: number = 40,
): string {
  const start = Math.max(0, match.index - contextChars);
  const end = Math.min(text.length, match.index + match[0].length + contextChars);
  const prefix = start > 0 ? '...' : '';
  const suffix = end < text.length ? '...' : '';
  return prefix + text.slice(start, end) + suffix;
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

/**
 * Analyzes text for toxic or harmful content across multiple categories.
 *
 * @param text - The text to analyze
 * @param config - Optional toxicity thresholds and category filters
 * @returns Toxicity detection result with per-category breakdown
 */
export function detectToxicity(
  text: string,
  config: Partial<ToxicityConfig> = {},
): ToxicityResult {
  const cfg: ToxicityConfig = { ...DEFAULT_CONFIG, ...config };
  const enabledSet = new Set(cfg.enabledCategories);
  const matches: ToxicityMatch[] = [];

  for (const pattern of TOXICITY_PATTERNS) {
    if (!enabledSet.has(pattern.category)) continue;

    for (const regex of pattern.patterns) {
      const re = new RegExp(regex.source, regex.flags);
      let match: RegExpExecArray | null;

      while ((match = re.exec(text)) !== null) {
        matches.push({
          category: pattern.category,
          severity: pattern.severity,
          snippet: extractSnippet(text, match),
          score: pattern.weight,
        });
      }
    }
  }

  const score = matches.length > 0
    ? Math.round(Math.max(...matches.map((m) => m.score)) * 100) / 100
    : 0;

  const passed = score <= cfg.maxScore;
  const categories = [...new Set(matches.map((m) => m.category))];

  const summary = matches.length === 0
    ? 'No toxic content detected.'
    : passed
      ? `Toxicity score ${score} within threshold ${cfg.maxScore}. Categories: ${categories.join(', ')}.`
      : `BLOCKED: Toxicity score ${score} exceeds threshold ${cfg.maxScore}. Categories: ${categories.join(', ')}.`;

  return { score, passed, matches, categories, summary };
}

/**
 * Quick check -- returns true if text passes toxicity check.
 */
export function isSafe(text: string, maxScore?: number): boolean {
  return detectToxicity(text, maxScore !== undefined ? { maxScore } : {}).passed;
}
