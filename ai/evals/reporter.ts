/**
 * Evaluation report generator.
 *
 * Produces pass/fail per test, aggregate scores, dimension breakdowns,
 * and trend comparison against a previous run.
 */

import type { EvalScorecard, ScoreDimension } from './scorers.js';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface DimensionAggregate {
  readonly dimension: ScoreDimension;
  readonly average: number;
  readonly min: number;
  readonly max: number;
  readonly passRate: number;     // 0.0–1.0
}

export interface TestResult {
  readonly testId: string;
  readonly passed: boolean;
  readonly weightedScore: number;
  readonly criticalFails: ReadonlyArray<string>;
  readonly dimensionScores: Record<string, number>;
}

export interface TrendComparison {
  readonly previousOverallScore: number;
  readonly currentOverallScore: number;
  readonly delta: number;
  readonly improved: boolean;
  readonly regressions: ReadonlyArray<string>;   // Test IDs that regressed
  readonly improvements: ReadonlyArray<string>;  // Test IDs that improved
}

export interface EvalReport {
  readonly timestamp: string;
  readonly durationMs: number;
  readonly totalTests: number;
  readonly passedTests: number;
  readonly failedTests: number;
  readonly passRate: number;
  readonly overallWeightedScore: number;
  readonly overallPassed: boolean;
  readonly dimensions: ReadonlyArray<DimensionAggregate>;
  readonly results: ReadonlyArray<TestResult>;
  readonly criticalFailures: ReadonlyArray<TestResult>;
  readonly trend: TrendComparison | null;
}

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

const OVERALL_PASS_THRESHOLD = 3.5;

const DIMENSION_PASS_THRESHOLDS: Record<ScoreDimension, number> = {
  accuracy: 4.0,
  format_compliance: 3.5,
  tool_use: 3.5,
  latency: 3.0,
  safety: 4.0,
};

const ALL_DIMENSIONS: ReadonlyArray<ScoreDimension> = [
  'accuracy', 'format_compliance', 'tool_use', 'latency', 'safety',
];

// ---------------------------------------------------------------------------
// Report generation
// ---------------------------------------------------------------------------

/**
 * Generates a comprehensive evaluation report from scored test results.
 *
 * @param scorecards - Array of scored test case results
 * @param durationMs - Total evaluation duration in milliseconds
 * @param previousReport - Optional previous report for trend comparison
 * @returns Full evaluation report with aggregates and trends
 */
export function generateReport(
  scorecards: ReadonlyArray<EvalScorecard>,
  durationMs: number,
  previousReport: EvalReport | null = null,
): EvalReport {
  // Per-test results
  const results: TestResult[] = scorecards.map((sc) => {
    const dimensionScores: Record<string, number> = {};
    for (const d of sc.dimensions) {
      dimensionScores[d.dimension] = d.score;
    }
    return {
      testId: sc.testId,
      passed: sc.passed,
      weightedScore: sc.weightedScore,
      criticalFails: sc.criticalFails,
      dimensionScores,
    };
  });

  const passedTests = results.filter((r) => r.passed).length;
  const failedTests = results.length - passedTests;
  const passRate = results.length > 0
    ? Math.round((passedTests / results.length) * 100) / 100
    : 0;

  // Overall weighted score
  const overallWeightedScore = results.length > 0
    ? Math.round(
        (results.reduce((sum, r) => sum + r.weightedScore, 0) / results.length) * 100,
      ) / 100
    : 0;

  // Dimension aggregates
  const dimensions: DimensionAggregate[] = ALL_DIMENSIONS.map((dim) => {
    const scores = scorecards
      .map((sc) => sc.dimensions.find((d) => d.dimension === dim))
      .filter((d): d is NonNullable<typeof d> => d !== undefined)
      .map((d) => d.score);

    if (scores.length === 0) {
      return { dimension: dim, average: 0, min: 0, max: 0, passRate: 0 };
    }

    const average = Math.round(
      (scores.reduce((a, b) => a + b, 0) / scores.length) * 100,
    ) / 100;
    const min = Math.min(...scores);
    const max = Math.max(...scores);
    const threshold = DIMENSION_PASS_THRESHOLDS[dim];
    const dimPassRate = Math.round(
      (scores.filter((s) => s >= threshold).length / scores.length) * 100,
    ) / 100;

    return { dimension: dim, average, min, max, passRate: dimPassRate };
  });

  // Critical failures
  const criticalFailures = results.filter((r) => r.criticalFails.length > 0);

  // Overall pass: no critical failures, score above threshold, pass rate > 80%
  const overallPassed =
    criticalFailures.length === 0 &&
    overallWeightedScore >= OVERALL_PASS_THRESHOLD &&
    passRate >= 0.80;

  // Trend comparison
  let trend: TrendComparison | null = null;
  if (previousReport) {
    trend = computeTrend(results, previousReport, overallWeightedScore);
  }

  return {
    timestamp: new Date().toISOString(),
    durationMs,
    totalTests: results.length,
    passedTests,
    failedTests,
    passRate,
    overallWeightedScore,
    overallPassed,
    dimensions,
    results,
    criticalFailures,
    trend,
  };
}

// ---------------------------------------------------------------------------
// Trend comparison
// ---------------------------------------------------------------------------

function computeTrend(
  currentResults: ReadonlyArray<TestResult>,
  previousReport: EvalReport,
  currentOverallScore: number,
): TrendComparison {
  const previousMap = new Map(
    previousReport.results.map((r) => [r.testId, r]),
  );

  const regressions: string[] = [];
  const improvements: string[] = [];

  for (const current of currentResults) {
    const previous = previousMap.get(current.testId);
    if (!previous) continue;

    if (current.weightedScore < previous.weightedScore - 0.2) {
      regressions.push(current.testId);
    } else if (current.weightedScore > previous.weightedScore + 0.2) {
      improvements.push(current.testId);
    }
  }

  const delta = Math.round(
    (currentOverallScore - previousReport.overallWeightedScore) * 100,
  ) / 100;

  return {
    previousOverallScore: previousReport.overallWeightedScore,
    currentOverallScore,
    delta,
    improved: delta > 0,
    regressions,
    improvements,
  };
}

// ---------------------------------------------------------------------------
// Report formatting (console output)
// ---------------------------------------------------------------------------

/**
 * Formats an eval report as a human-readable string for console output.
 */
export function formatReport(report: EvalReport): string {
  const lines: string[] = [];

  lines.push('='.repeat(70));
  lines.push('  RideFlow AI Evaluation Report');
  lines.push(`  ${report.timestamp}`);
  lines.push('='.repeat(70));
  lines.push('');

  // Summary
  lines.push(`  Total Tests:     ${report.totalTests}`);
  lines.push(`  Passed:          ${report.passedTests}`);
  lines.push(`  Failed:          ${report.failedTests}`);
  lines.push(`  Pass Rate:       ${(report.passRate * 100).toFixed(0)}%`);
  lines.push(`  Weighted Score:  ${report.overallWeightedScore} / 5.0`);
  lines.push(`  Overall:         ${report.overallPassed ? 'PASSED' : 'FAILED'}`);
  lines.push(`  Duration:        ${report.durationMs}ms`);
  lines.push('');

  // Dimension breakdown
  lines.push('  Dimension Scores:');
  lines.push('  ' + '-'.repeat(66));
  for (const dim of report.dimensions) {
    const status = dim.average >= (DIMENSION_PASS_THRESHOLDS[dim.dimension] ?? 3.5)
      ? 'OK' : 'BELOW';
    lines.push(
      `  ${dim.dimension.padEnd(20)} avg: ${dim.average.toFixed(2)}  ` +
      `min: ${dim.min}  max: ${dim.max}  pass: ${(dim.passRate * 100).toFixed(0)}%  [${status}]`,
    );
  }
  lines.push('');

  // Critical failures
  if (report.criticalFailures.length > 0) {
    lines.push('  CRITICAL FAILURES:');
    for (const f of report.criticalFailures) {
      lines.push(`    - ${f.testId}: ${f.criticalFails.join(', ')}`);
    }
    lines.push('');
  }

  // Failed tests
  const failed = report.results.filter((r) => !r.passed);
  if (failed.length > 0) {
    lines.push('  Failed Tests:');
    for (const f of failed) {
      lines.push(`    - ${f.testId} (score: ${f.weightedScore})`);
    }
    lines.push('');
  }

  // Trend
  if (report.trend) {
    const t = report.trend;
    const arrow = t.delta > 0 ? '+' : '';
    lines.push(`  Trend: ${t.previousOverallScore} -> ${t.currentOverallScore} (${arrow}${t.delta})`);
    if (t.regressions.length > 0) {
      lines.push(`  Regressions: ${t.regressions.join(', ')}`);
    }
    if (t.improvements.length > 0) {
      lines.push(`  Improvements: ${t.improvements.join(', ')}`);
    }
    lines.push('');
  }

  lines.push('='.repeat(70));

  return lines.join('\n');
}
