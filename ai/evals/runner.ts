/**
 * EvalRunner -- loads test cases, runs them against a live or mocked LLM,
 * scores with the rubric, and produces evaluation reports.
 */

import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { z } from 'zod';
import {
  scoreTestCase,
  type EvalTestCase,
  type EvalActualOutput,
  type EvalScorecard,
} from './scorers.js';
import { generateReport, type EvalReport } from './reporter.js';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface LlmAdapter {
  /**
   * Sends input to the LLM and returns the response plus metadata.
   */
  call(input: string, context?: Record<string, unknown>): Promise<EvalActualOutput>;
}

export interface EvalRunConfig {
  readonly testDir: string;
  readonly llmAdapter: LlmAdapter;
  readonly tags?: ReadonlyArray<string>;        // Filter test cases by tag
  readonly concurrency?: number;                 // Parallel test execution
  readonly previousReport?: EvalReport | null;  // For trend comparison
}

export interface EvalRunResult {
  readonly report: EvalReport;
  readonly exitCode: number;
}

// ---------------------------------------------------------------------------
// Test case schema validation
// ---------------------------------------------------------------------------

const TestCaseSchema = z.object({
  id: z.string(),
  name: z.string(),
  input: z.string(),
  expected_output: z.record(z.unknown()),
  pass_criteria: z.record(z.unknown()),
  tags: z.array(z.string()),
  context: z.record(z.unknown()).optional(),
});

// ---------------------------------------------------------------------------
// Test case loading
// ---------------------------------------------------------------------------

/**
 * Loads all test case JSON files from the given directory.
 * Each file should contain a JSON array of test cases.
 */
function loadTestCases(testDir: string): ReadonlyArray<EvalTestCase> {
  const files = readdirSync(testDir).filter((f) => f.endsWith('.json'));
  const allCases: EvalTestCase[] = [];

  for (const file of files) {
    const filePath = join(testDir, file);
    const content = readFileSync(filePath, 'utf-8');
    const parsed = JSON.parse(content) as unknown;

    if (!Array.isArray(parsed)) {
      console.warn(`Skipping ${file}: expected JSON array at top level.`);
      continue;
    }

    for (const item of parsed) {
      const result = TestCaseSchema.safeParse(item);
      if (result.success) {
        allCases.push(result.data);
      } else {
        console.warn(`Invalid test case in ${file}:`, result.error.flatten());
      }
    }
  }

  return allCases;
}

/**
 * Filters test cases by tags. If no tags specified, returns all.
 */
function filterByTags(
  cases: ReadonlyArray<EvalTestCase>,
  tags?: ReadonlyArray<string>,
): ReadonlyArray<EvalTestCase> {
  if (!tags || tags.length === 0) return cases;
  const tagSet = new Set(tags);
  return cases.filter((tc) => tc.tags.some((t) => tagSet.has(t)));
}

// ---------------------------------------------------------------------------
// Execution helpers
// ---------------------------------------------------------------------------

/**
 * Runs a single test case against the LLM adapter and scores the result.
 */
async function runSingleTest(
  testCase: EvalTestCase,
  adapter: LlmAdapter,
): Promise<{ testCase: EvalTestCase; scorecard: EvalScorecard; error?: string }> {
  try {
    const actual = await adapter.call(testCase.input, testCase.context);
    const scorecard = scoreTestCase(testCase, actual);
    return { testCase, scorecard };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    // Score as complete failure
    const failOutput: EvalActualOutput = {
      response: '',
      toolCalled: null,
      toolArgs: null,
      latencyMs: 999999,
    };
    const scorecard = scoreTestCase(testCase, failOutput);
    return { testCase, scorecard, error: message };
  }
}

/**
 * Runs tests with bounded concurrency.
 */
async function runWithConcurrency<T, R>(
  items: ReadonlyArray<T>,
  concurrency: number,
  fn: (item: T) => Promise<R>,
): Promise<ReadonlyArray<R>> {
  const results: R[] = [];
  const executing = new Set<Promise<void>>();

  for (const item of items) {
    const p = fn(item).then((result) => {
      results.push(result);
    });

    const tracked = p.then(() => { executing.delete(tracked); });
    executing.add(tracked);

    if (executing.size >= concurrency) {
      await Promise.race(executing);
    }
  }

  await Promise.all(executing);
  return results;
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

/**
 * Runs the full evaluation suite.
 *
 * @param config - Eval run configuration with test directory and LLM adapter
 * @returns Evaluation report and exit code (0 = pass, 1 = fail)
 */
export async function runEvals(config: EvalRunConfig): Promise<EvalRunResult> {
  const {
    testDir,
    llmAdapter,
    tags,
    concurrency = 3,
    previousReport = null,
  } = config;

  console.log(`Loading test cases from: ${testDir}`);
  const allCases = loadTestCases(testDir);
  const filteredCases = filterByTags(allCases, tags);

  console.log(`Running ${filteredCases.length} test cases (${allCases.length} total, concurrency: ${concurrency})...`);

  const startTime = Date.now();

  const results = await runWithConcurrency(
    filteredCases,
    concurrency,
    (tc) => runSingleTest(tc, llmAdapter),
  );

  const durationMs = Date.now() - startTime;

  // Log errors
  const errors = results.filter((r) => r.error);
  if (errors.length > 0) {
    console.warn(`${errors.length} test(s) had execution errors.`);
    for (const e of errors) {
      console.warn(`  - ${e.testCase.id}: ${e.error}`);
    }
  }

  // Generate report
  const scorecards = results.map((r) => r.scorecard);
  const report = generateReport(scorecards, durationMs, previousReport);

  const exitCode = report.overallPassed ? 0 : 1;

  return { report, exitCode };
}

/**
 * Creates a mock LLM adapter for testing the eval framework itself.
 */
export function createMockAdapter(
  responses: Record<string, EvalActualOutput>,
): LlmAdapter {
  return {
    async call(input: string): Promise<EvalActualOutput> {
      // Match by substring in input
      for (const [key, value] of Object.entries(responses)) {
        if (input.includes(key)) return value;
      }

      return {
        response: 'I could not process your request.',
        toolCalled: null,
        toolArgs: null,
        latencyMs: 500,
      };
    },
  };
}
