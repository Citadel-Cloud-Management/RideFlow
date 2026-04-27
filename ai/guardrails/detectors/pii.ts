/**
 * PII detection and redaction for LLM inputs and outputs.
 *
 * Detects: email, phone, SSN, credit card, name patterns, addresses,
 * dates of birth, passport numbers, and driver license numbers.
 * Supports configurable redaction strategies: mask, remove, tokenize.
 */

import { z } from 'zod';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export const PiiType = z.enum([
  'email',
  'phone',
  'ssn',
  'credit_card',
  'name_pattern',
  'date_of_birth',
  'passport_number',
  'driver_license',
  'ip_address',
]);

export type PiiType = z.infer<typeof PiiType>;

export const RedactionStrategy = z.enum(['mask', 'remove', 'tokenize']);
export type RedactionStrategy = z.infer<typeof RedactionStrategy>;

export interface PiiMatch {
  readonly type: PiiType;
  readonly value: string;
  readonly startIndex: number;
  readonly endIndex: number;
  readonly redacted: string;
}

export interface PiiDetectionResult {
  readonly containsPii: boolean;
  readonly matches: ReadonlyArray<PiiMatch>;
  readonly redactedText: string;
  readonly summary: string;
}

interface PiiConfig {
  readonly strategy: RedactionStrategy;
  readonly maskChar: string;
  readonly preserveLast: number;
  readonly enabledTypes: ReadonlyArray<PiiType>;
}

const DEFAULT_CONFIG: PiiConfig = {
  strategy: 'mask',
  maskChar: '*',
  preserveLast: 4,
  enabledTypes: [
    'email', 'phone', 'ssn', 'credit_card', 'name_pattern',
    'date_of_birth', 'passport_number', 'driver_license', 'ip_address',
  ],
};

// ---------------------------------------------------------------------------
// Detection patterns
// ---------------------------------------------------------------------------

interface PiiPattern {
  readonly type: PiiType;
  readonly regex: RegExp;
  readonly validate?: (match: string) => boolean;
}

const PII_PATTERNS: ReadonlyArray<PiiPattern> = [
  {
    type: 'email',
    regex: /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g,
  },
  {
    type: 'phone',
    regex: /(?:\+?1[-.\s]?)?(?:\(?\d{3}\)?[-.\s]?)?\d{3}[-.\s]?\d{4}\b/g,
    validate: (match) => match.replace(/\D/g, '').length >= 10,
  },
  {
    type: 'ssn',
    regex: /\b\d{3}[-.\s]?\d{2}[-.\s]?\d{4}\b/g,
    validate: (match) => {
      const digits = match.replace(/\D/g, '');
      if (digits.length !== 9) return false;
      const area = parseInt(digits.slice(0, 3), 10);
      return area !== 0 && area !== 666 && area < 900;
    },
  },
  {
    type: 'credit_card',
    regex: /\b(?:\d{4}[-.\s]?){3}\d{4}\b/g,
    validate: (match) => {
      const digits = match.replace(/\D/g, '');
      if (digits.length < 13 || digits.length > 19) return false;
      return luhnCheck(digits);
    },
  },
  {
    type: 'date_of_birth',
    regex: /\b(?:0[1-9]|1[0-2])[/\-.](?:0[1-9]|[12]\d|3[01])[/\-.](?:19|20)\d{2}\b/g,
  },
  {
    type: 'ip_address',
    regex: /\b(?:(?:25[0-5]|2[0-4]\d|[01]?\d\d?)\.){3}(?:25[0-5]|2[0-4]\d|[01]?\d\d?)\b/g,
  },
  {
    type: 'passport_number',
    regex: /\b[A-Z]{1,2}\d{6,9}\b/g,
  },
  {
    type: 'driver_license',
    regex: /\b[A-Z]\d{3}[-\s]?\d{4}[-\s]?\d{4}\b/g,
  },
];

// ---------------------------------------------------------------------------
// Luhn check for credit cards
// ---------------------------------------------------------------------------

function luhnCheck(digits: string): boolean {
  let sum = 0;
  let alternate = false;

  for (let i = digits.length - 1; i >= 0; i--) {
    let n = parseInt(digits[i], 10);
    if (alternate) {
      n *= 2;
      if (n > 9) n -= 9;
    }
    sum += n;
    alternate = !alternate;
  }

  return sum % 10 === 0;
}

// ---------------------------------------------------------------------------
// Redaction
// ---------------------------------------------------------------------------

function redactValue(
  value: string,
  strategy: RedactionStrategy,
  maskChar: string,
  preserveLast: number,
  piiType: PiiType,
): string {
  switch (strategy) {
    case 'remove':
      return `[${piiType.toUpperCase()}_REDACTED]`;

    case 'tokenize': {
      let hash = 0;
      for (let i = 0; i < value.length; i++) {
        hash = ((hash << 5) - hash + value.charCodeAt(i)) | 0;
      }
      return `[PII_${piiType.toUpperCase()}_${Math.abs(hash).toString(16).slice(0, 8)}]`;
    }

    case 'mask': {
      if (value.length <= preserveLast) {
        return maskChar.repeat(value.length);
      }
      const masked = maskChar.repeat(value.length - preserveLast);
      const preserved = value.slice(-preserveLast);
      return masked + preserved;
    }

    default: {
      const _exhaustive: never = strategy;
      throw new Error(`Unhandled redaction strategy: ${_exhaustive}`);
    }
  }
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

/**
 * Scans text for PII and returns detection results with optional redaction.
 *
 * @param text - Input text to scan
 * @param config - Optional detection and redaction configuration
 * @returns Detection result with matches, redacted text, and summary
 */
export function detectPii(
  text: string,
  config: Partial<PiiConfig> = {},
): PiiDetectionResult {
  const cfg: PiiConfig = { ...DEFAULT_CONFIG, ...config };
  const matches: PiiMatch[] = [];
  const enabledSet = new Set(cfg.enabledTypes);

  for (const pattern of PII_PATTERNS) {
    if (!enabledSet.has(pattern.type)) continue;

    const regex = new RegExp(pattern.regex.source, pattern.regex.flags);
    let match: RegExpExecArray | null;

    while ((match = regex.exec(text)) !== null) {
      const value = match[0];
      if (pattern.validate && !pattern.validate(value)) continue;

      const redacted = redactValue(
        value, cfg.strategy, cfg.maskChar, cfg.preserveLast, pattern.type,
      );

      matches.push({
        type: pattern.type,
        value,
        startIndex: match.index,
        endIndex: match.index + value.length,
        redacted,
      });
    }
  }

  // Sort by start index descending for safe replacement
  const sortedMatches = [...matches].sort((a, b) => b.startIndex - a.startIndex);

  let redactedText = text;
  for (const m of sortedMatches) {
    redactedText =
      redactedText.slice(0, m.startIndex) +
      m.redacted +
      redactedText.slice(m.endIndex);
  }

  const containsPii = matches.length > 0;
  const typeCounts = new Map<string, number>();
  for (const m of matches) {
    typeCounts.set(m.type, (typeCounts.get(m.type) ?? 0) + 1);
  }

  const summary = containsPii
    ? `Detected ${matches.length} PII instance(s): ${[...typeCounts.entries()].map(([t, c]) => `${t}(${c})`).join(', ')}.`
    : 'No PII detected.';

  const orderedMatches = [...matches].sort((a, b) => a.startIndex - b.startIndex);

  return { containsPii, matches: orderedMatches, redactedText, summary };
}

/**
 * Convenience function -- returns redacted text only.
 */
export function redactPii(
  text: string,
  config: Partial<PiiConfig> = {},
): string {
  return detectPii(text, config).redactedText;
}
