/**
 * Spanish Pension System Crash Simulator (2024-2080)
 * Entry point — orchestrates Monte Carlo runs with progress reporting.
 */

import * as cliProgress from 'cli-progress';
import * as path from 'path';
import { SimulationEngine } from './SimulationEngine';
import { ReportGenerator } from './ReportGenerator';
import { HTMLReportGenerator } from './HTMLReportGenerator';
import { printAllASCIICharts } from './ASCIICharts';
import { SPAIN_2024_PARAMS, SIMULATION_ITERATIONS } from './config';
import { IterationResult } from './types';

function printBanner(): void {
  console.log('\n' + '═'.repeat(65));
  console.log('  SPANISH PENSION SYSTEM CRASH SIMULATOR (2024-2080)');
  console.log('  Monte Carlo Engine — v2.0.0');
  console.log('  Actuarial Model: Pay-As-You-Go (PAYG) / Reparto');
  console.log('═'.repeat(65));
  console.log(`  Iterations:   ${SIMULATION_ITERATIONS.toLocaleString()}`);
  console.log(`  Horizon:      ${SPAIN_2024_PARAMS.startYear}–${SPAIN_2024_PARAMS.endYear}`);
  console.log(`  Stochastics:  CPI · GDP · Migration · Fertility · LE · TFP · Portfolio`);
  console.log('═'.repeat(65) + '\n');
}

function printResults(report: ReturnType<ReportGenerator['generate']>): void {
  const cs = report.collapseStats;
  const rf = report.reserveFundStats;

  console.log('\n' + '─'.repeat(65));
  console.log('  SIMULATION RESULTS');
  console.log('─'.repeat(65));

  console.log(`\n  📊 Collapse Statistics (${SIMULATION_ITERATIONS.toLocaleString()} iterations):`);
  console.log(`     Iterations that collapsed: ${cs.pctCollapsed}%`);
  console.log(`     Collapse Year P5  (pessimistic): ${cs.p5  ?? 'No collapse'}`);
  console.log(`     Collapse Year P50 (baseline):    ${cs.p50 ?? 'No collapse'}`);
  console.log(`     Collapse Year P95 (optimistic):  ${cs.p95 ?? 'No collapse'}`);
  console.log(`     Mean collapse year:              ${cs.mean ?? 'N/A'}`);

  console.log(`\n  💶 Reserve Fund at 2080 (€B):`);
  console.log(`     P5  (worst):   €${rf.p5_finalFund}B`);
  console.log(`     P50 (median):  €${rf.p50_finalFund}B`);
  console.log(`     P95 (best):    €${rf.p95_finalFund}B`);

  console.log(`\n  📋 Scenario Breakdown:`);
  const sb = report.scenarioBreakdown;
  for (const [, scenario] of Object.entries(sb)) {
    console.log(`\n     ── ${scenario.label} ──`);
    console.log(`        Collapse Year: ${scenario.collapseYear ?? 'No collapse by 2080'}`);
    const mid = scenario.keyYears.find(k => k.year === 2050);
    if (mid) {
      console.log(`        @ 2050: Fund €${mid.reserveFund}B | Balance €${mid.balance}B/yr | Dep.Ratio ${mid.dependencyRatio}`);
    }
  }

  console.log('\n' + '─'.repeat(65));
  console.log('  TOP IMPROVEMENT SUGGESTIONS:');
  console.log('─'.repeat(65));
  for (const imp of report.improvements.slice(0, 3)) {
    console.log(`\n  [${imp.id}] ${imp.title} (complexity: ${imp.complexity})`);
    console.log(`      ${imp.rationale.substring(0, 130)}...`);
  }
  console.log('\n' + '─'.repeat(65) + '\n');
}

async function main(): Promise<void> {
  printBanner();

  const engine = new SimulationEngine(SPAIN_2024_PARAMS);
  const results: IterationResult[] = [];

  // ── Progress bar ──────────────────────────────────────────────────────────
  const bar = new cliProgress.SingleBar(
    {
      format: '  Running |{bar}| {percentage}% | {value}/{total} iterations | ETA: {eta}s',
      barCompleteChar: '█',
      barIncompleteChar: '░',
      hideCursor: true,
    },
    cliProgress.Presets.shades_classic
  );

  bar.start(SIMULATION_ITERATIONS, 0);

  const startTime = Date.now();

  for (let i = 0; i < SIMULATION_ITERATIONS; i++) {
    results.push(engine.runIteration(i));
    if (i % 100 === 0) bar.update(i);
  }

  bar.update(SIMULATION_ITERATIONS);
  bar.stop();

  const elapsed = ((Date.now() - startTime) / 1000).toFixed(1);
  console.log(`\n  Completed ${SIMULATION_ITERATIONS.toLocaleString()} iterations in ${elapsed}s`);

  // ── Generate report ───────────────────────────────────────────────────────
  const generator = new ReportGenerator(results, SIMULATION_ITERATIONS);
  const report = generator.generate();

  printResults(report);

  // ── ASCII terminal charts ─────────────────────────────────────────────────
  printAllASCIICharts(report, results);

  // ── Write JSON + HTML reports ─────────────────────────────────────────────
  console.log('\n  Output files:');
  const jsonPath = path.join(process.cwd(), 'simulation_report.json');
  generator.writeToFile(report, jsonPath);

  const htmlPath = path.join(process.cwd(), 'simulation_report.html');
  const htmlGen = new HTMLReportGenerator(results, report);
  htmlGen.generate(htmlPath);
}

main().catch(err => {
  console.error('Fatal error:', err);
  process.exit(1);
});
