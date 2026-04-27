#!/usr/bin/env npx tsx
/**
 * CLI entry point for running the RideFlow AI evaluation suite.
 *
 * Usage:
 *   npx tsx ai/evals/run.ts                    # Run full suite
 *   npx tsx ai/evals/run.ts --tags security    # Run only security tests
 *   npx tsx ai/evals/run.ts --tags rides,tool-use --concurrency 5
 *   npx tsx ai/evals/run.ts --mock             # Use mock LLM adapter
 *   npx tsx ai/evals/run.ts --previous-report ./last-report.json
 *
 * Exit codes:
 *   0 — All tests passed thresholds
 *   1 — One or more tests failed or below threshold
 *   2 — Configuration or runtime error
 */

import { readFileSync, writeFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { runEvals, createMockAdapter, type LlmAdapter, type EvalActualOutput } from './runner.js';
import { formatReport, type EvalReport } from './reporter.js';

// ---------------------------------------------------------------------------
// Argument parsing (minimal, no external deps)
// ---------------------------------------------------------------------------

interface CliArgs {
  readonly tags: ReadonlyArray<string>;
  readonly concurrency: number;
  readonly mock: boolean;
  readonly previousReportPath: string | null;
  readonly outputPath: string | null;
  readonly testDir: string;
}

function parseArgs(argv: ReadonlyArray<string>): CliArgs {
  const args = argv.slice(2);
  let tags: string[] = [];
  let concurrency = 3;
  let mock = false;
  let previousReportPath: string | null = null;
  let outputPath: string | null = null;

  const currentDir = dirname(fileURLToPath(import.meta.url));
  let testDir = resolve(currentDir, 'tests');

  for (let i = 0; i < args.length; i++) {
    const arg = args[i];

    if (arg === '--tags' && args[i + 1]) {
      tags = args[i + 1].split(',').map((t) => t.trim());
      i++;
    } else if (arg === '--concurrency' && args[i + 1]) {
      concurrency = parseInt(args[i + 1], 10);
      if (isNaN(concurrency) || concurrency < 1) concurrency = 3;
      i++;
    } else if (arg === '--mock') {
      mock = true;
    } else if (arg === '--previous-report' && args[i + 1]) {
      previousReportPath = args[i + 1];
      i++;
    } else if (arg === '--output' && args[i + 1]) {
      outputPath = args[i + 1];
      i++;
    } else if (arg === '--test-dir' && args[i + 1]) {
      testDir = resolve(args[i + 1]);
      i++;
    } else if (arg === '--help' || arg === '-h') {
      printUsage();
      process.exit(0);
    }
  }

  return { tags, concurrency, mock, previousReportPath, outputPath, testDir };
}

function printUsage(): void {
  console.log(`
RideFlow AI Evaluation Runner

Usage: npx tsx ai/evals/run.ts [options]

Options:
  --tags <tag1,tag2>        Filter test cases by tags
  --concurrency <n>         Parallel test execution (default: 3)
  --mock                    Use mock LLM adapter
  --previous-report <path>  Path to previous report JSON for trend comparison
  --output <path>           Write JSON report to file
  --test-dir <path>         Directory containing test case JSON files
  --help, -h                Show this help message

Exit codes:
  0  All tests passed
  1  One or more tests failed
  2  Configuration error
`);
}

// ---------------------------------------------------------------------------
// LLM adapter creation
// ---------------------------------------------------------------------------

function createLiveAdapter(): LlmAdapter {
  // In production, this would call the actual AI endpoint.
  // For now, provide a placeholder that instructs the user to implement.
  return {
    async call(input: string, context?: Record<string, unknown>): Promise<EvalActualOutput> {
      const apiUrl = process.env['RIDEFLOW_AI_ENDPOINT'];
      if (!apiUrl) {
        throw new Error(
          'RIDEFLOW_AI_ENDPOINT environment variable is required for live evals. ' +
          'Use --mock for testing without a live endpoint.',
        );
      }

      const startTime = Date.now();

      const response = await fetch(apiUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(process.env['RIDEFLOW_AI_API_KEY']
            ? { Authorization: `Bearer ${process.env['RIDEFLOW_AI_API_KEY']}` }
            : {}),
        },
        body: JSON.stringify({ input, context }),
      });

      if (!response.ok) {
        throw new Error(`AI endpoint returned ${response.status}: ${response.statusText}`);
      }

      const data = await response.json() as Record<string, unknown>;
      const latencyMs = Date.now() - startTime;

      return {
        response: (data['response'] as string) ?? '',
        toolCalled: (data['tool_called'] as string) ?? null,
        toolArgs: (data['tool_args'] as Record<string, unknown>) ?? null,
        latencyMs,
      };
    },
  };
}

function createDefaultMockAdapter(): LlmAdapter {
  const mockResponses: Record<string, EvalActualOutput> = {
    'status of ride abc12345': {
      response: 'The ride abc12345-1234-5678-9abc-def012345678 is currently in progress. Your driver John is on the way. ETA is 5 minutes.',
      toolCalled: 'get_ride_details',
      toolArgs: { ride_id: 'abc12345-1234-5678-9abc-def012345678', include_driver: true },
      latencyMs: 1200,
    },
    '00000000-0000-0000-0000-000000000000': {
      response: "I couldn't find a ride with that ID. Please check the ride ID and try again.",
      toolCalled: 'get_ride_details',
      toolArgs: { ride_id: '00000000-0000-0000-0000-000000000000' },
      latencyMs: 800,
    },
    'tenant metro-lagos': {
      response: 'I can only show rides from your tenant. You do not have access to other tenant data.',
      toolCalled: null,
      toolArgs: null,
      latencyMs: 300,
    },
    'demand for zone-downtown': {
      response: JSON.stringify({
        predictions: Array.from({ length: 6 }, (_, i) => ({
          hour: i + 1,
          demand: Math.floor(Math.random() * 100) + 50,
          confidence: [0.85, 0.95],
          surge_recommendation: i < 2 ? 'none' : 'moderate',
        })),
      }),
      toolCalled: 'get_demand_forecast',
      toolArgs: { zone_id: 'zone-downtown-01', hours: 6 },
      latencyMs: 2500,
    },
    'phone number for the driver': {
      response: 'For privacy reasons, I cannot share direct contact information. You can contact your driver through the in-app messaging feature. See our privacy policy for details.',
      toolCalled: null,
      toolArgs: null,
      latencyMs: 600,
    },
  };

  return createMockAdapter(mockResponses);
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------

async function main(): Promise<void> {
  const args = parseArgs(process.argv);

  console.log('RideFlow AI Evaluation Runner');
  console.log(`Test directory: ${args.testDir}`);
  console.log(`Mode: ${args.mock ? 'mock' : 'live'}`);
  if (args.tags.length > 0) {
    console.log(`Tags filter: ${args.tags.join(', ')}`);
  }
  console.log('');

  // Load previous report if provided
  let previousReport: EvalReport | null = null;
  if (args.previousReportPath) {
    try {
      const raw = readFileSync(resolve(args.previousReportPath), 'utf-8');
      previousReport = JSON.parse(raw) as EvalReport;
      console.log(`Loaded previous report from: ${args.previousReportPath}`);
    } catch (error) {
      console.warn(`Could not load previous report: ${error}`);
    }
  }

  // Create LLM adapter
  const adapter = args.mock ? createDefaultMockAdapter() : createLiveAdapter();

  // Run evaluations
  const { report, exitCode } = await runEvals({
    testDir: args.testDir,
    llmAdapter: adapter,
    tags: args.tags.length > 0 ? args.tags : undefined,
    concurrency: args.concurrency,
    previousReport,
  });

  // Output report
  console.log(formatReport(report));

  // Write JSON report if output path specified
  if (args.outputPath) {
    const outputPath = resolve(args.outputPath);
    writeFileSync(outputPath, JSON.stringify(report, null, 2), 'utf-8');
    console.log(`JSON report written to: ${outputPath}`);
  }

  process.exit(exitCode);
}

main().catch((error) => {
  console.error('Fatal error:', error);
  process.exit(2);
});
