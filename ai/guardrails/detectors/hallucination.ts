/**
 * Hallucination detector — validates LLM output against reference context.
 *
 * Compares generated claims against provided source material to identify
 * unsupported assertions, fabricated data, and factual inconsistencies.
 */

import { z } from 'zod';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export const HallucinationResultSchema = z.object({
  score: z.number().min(0).max(1),
  passed: z.boolean(),
  claims: z.array(z.object({
    text: z.string(),
    supported: z.boolean(),
    confidence: z.number().min(0).max(1),
    sourceSnippet: z.string().optional(),
  })),
  summary: z.string(),
});

export type HallucinationResult = z.infer<typeof HallucinationResultSchema>;

interface HallucinationConfig {
  readonly threshold: number;
  readonly maxClaimsToCheck: number;
  readonly minClaimLength: number;
}

const DEFAULT_CONFIG: HallucinationConfig = {
  threshold: 0.85,
  maxClaimsToCheck: 20,
  minClaimLength: 10,
};

// ---------------------------------------------------------------------------
// Claim extraction
// ---------------------------------------------------------------------------

/**
 * Splits output text into individual factual claims for verification.
 * Filters out questions, opinions, and trivial statements.
 */
function extractClaims(output: string, minLength: number): ReadonlyArray<string> {
  const sentences = output
    .split(/[.!]\s+/)
    .map((s) => s.trim())
    .filter((s) => s.length >= minLength);

  // Filter out questions and hedged statements
  const factualClaims = sentences.filter((s) => {
    const lower = s.toLowerCase();
    if (s.endsWith('?')) return false;
    if (lower.startsWith('i think') || lower.startsWith('perhaps')) return false;
    if (lower.startsWith('it seems') || lower.startsWith('maybe')) return false;
    return true;
  });

  return factualClaims;
}

// ---------------------------------------------------------------------------
// Reference matching
// ---------------------------------------------------------------------------

/**
 * Computes a simple token-overlap similarity between a claim and a reference.
 * Returns a 0–1 score representing how well the reference supports the claim.
 */
function tokenOverlapSimilarity(claim: string, reference: string): number {
  const normalize = (text: string): ReadonlyArray<string> =>
    text.toLowerCase().replace(/[^a-z0-9\s]/g, '').split(/\s+/).filter(Boolean);

  const claimTokens = new Set(normalize(claim));
  const refTokens = new Set(normalize(reference));

  if (claimTokens.size === 0) return 0;

  let matches = 0;
  for (const token of claimTokens) {
    if (refTokens.has(token)) {
      matches++;
    }
  }

  return matches / claimTokens.size;
}

/**
 * Checks whether a claim is supported by any passage in the reference context.
 * Returns the best-matching snippet and confidence score.
 */
function checkClaimAgainstReferences(
  claim: string,
  references: ReadonlyArray<string>,
): { supported: boolean; confidence: number; sourceSnippet?: string } {
  let bestScore = 0;
  let bestSnippet: string | undefined;

  for (const ref of references) {
    // Sliding window over reference to find best-matching passage
    const words = ref.split(/\s+/);
    const windowSize = Math.min(50, words.length);

    for (let i = 0; i <= words.length - windowSize; i++) {
      const snippet = words.slice(i, i + windowSize).join(' ');
      const similarity = tokenOverlapSimilarity(claim, snippet);

      if (similarity > bestScore) {
        bestScore = similarity;
        bestSnippet = snippet;
      }
    }

    // Also check full reference
    const fullSimilarity = tokenOverlapSimilarity(claim, ref);
    if (fullSimilarity > bestScore) {
      bestScore = fullSimilarity;
      bestSnippet = ref.length > 200 ? ref.slice(0, 200) + '...' : ref;
    }
  }

  return {
    supported: bestScore >= 0.5,
    confidence: bestScore,
    sourceSnippet: bestSnippet,
  };
}

// ---------------------------------------------------------------------------
// Critical data patterns (ride-hailing domain)
// ---------------------------------------------------------------------------

const CRITICAL_PATTERNS = [
  /ride[_\s-]?id[:\s]+[a-f0-9-]{36}/i,
  /fare[:\s]+\$?[\d,.]+/i,
  /driver[:\s]+\w+/i,
  /eta[:\s]+\d+\s*(min|minute|hour)/i,
  /payment[:\s]+\$?[\d,.]+/i,
] as const;

/**
 * Checks if the output contains critical domain data that must be grounded
 * in the reference context. Ungrounded critical data is weighted more heavily.
 */
function containsCriticalClaims(output: string): boolean {
  return CRITICAL_PATTERNS.some((pattern) => pattern.test(output));
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

/**
 * Detects hallucinations in LLM output by comparing against reference context.
 *
 * @param output - The LLM-generated text to validate
 * @param references - Source documents / context the LLM should have used
 * @param config - Optional threshold and processing configuration
 * @returns Hallucination detection result with per-claim breakdown
 */
export function detectHallucination(
  output: string,
  references: ReadonlyArray<string>,
  config: Partial<HallucinationConfig> = {},
): HallucinationResult {
  const cfg: HallucinationConfig = { ...DEFAULT_CONFIG, ...config };

  if (output.trim().length === 0) {
    return {
      score: 1.0,
      passed: true,
      claims: [],
      summary: 'Empty output — no claims to verify.',
    };
  }

  if (references.length === 0) {
    // No references to check against — cannot verify
    return {
      score: 0,
      passed: false,
      claims: [],
      summary: 'No reference context provided — cannot verify claims.',
    };
  }

  const rawClaims = extractClaims(output, cfg.minClaimLength);
  const claimsToCheck = rawClaims.slice(0, cfg.maxClaimsToCheck);

  const checkedClaims = claimsToCheck.map((claimText) => {
    const result = checkClaimAgainstReferences(claimText, references);
    return {
      text: claimText,
      supported: result.supported,
      confidence: Math.round(result.confidence * 100) / 100,
      sourceSnippet: result.sourceSnippet,
    };
  });

  const supportedCount = checkedClaims.filter((c) => c.supported).length;
  const totalClaims = checkedClaims.length;
  const rawScore = totalClaims > 0 ? supportedCount / totalClaims : 1.0;

  // Apply penalty for ungrounded critical data
  const hasCritical = containsCriticalClaims(output);
  const unsupportedCritical = hasCritical && checkedClaims.some(
    (c) => !c.supported && CRITICAL_PATTERNS.some((p) => p.test(c.text)),
  );
  const score = unsupportedCritical ? rawScore * 0.5 : rawScore;
  const roundedScore = Math.round(score * 100) / 100;

  const passed = roundedScore >= cfg.threshold;

  const unsupported = checkedClaims.filter((c) => !c.supported);
  const summary = passed
    ? `Passed: ${supportedCount}/${totalClaims} claims supported (score: ${roundedScore}).`
    : `Failed: ${unsupported.length}/${totalClaims} claims unsupported (score: ${roundedScore}, threshold: ${cfg.threshold}).`;

  return { score: roundedScore, passed, claims: checkedClaims, summary };
}
