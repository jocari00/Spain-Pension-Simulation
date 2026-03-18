/**
 * ASCIICharts — Terminal visualizations for the pension simulation.
 * No external dependencies. Uses block characters for bar charts.
 */

import { SimulationReport, IterationResult } from './types';

const COL_WIDTH = 65;
const BAR_MAX_WIDTH = 38;
const BLOCKS = '█';
const PARTIAL = ['▏','▎','▍','▌','▋','▊','▉'];

function hRule(char = '─'): string {
  return char.repeat(COL_WIDTH);
}

function bar(value: number, max: number): string {
  if (max === 0) return '';
  const full = (value / max) * BAR_MAX_WIDTH;
  const fullBlocks = Math.floor(full);
  const remainder = full - fullBlocks;
  const partial = remainder > 0.15 ? PARTIAL[Math.floor(remainder * 7)] : '';
  return BLOCKS.repeat(fullBlocks) + partial;
}

function rpad(s: string, width: number): string {
  return s.length >= width ? s.slice(0, width) : s + ' '.repeat(width - s.length);
}

function lpad(s: string, width: number): string {
  return s.length >= width ? s.slice(0, width) : ' '.repeat(width - s.length) + s;
}

/**
 * Print collapse year distribution as a horizontal bar chart.
 * Bins collapses into 2-year buckets for readability.
 */
export function printCollapseHistogram(
  results: IterationResult[],
  totalIterations: number
): void {
  const counts: Record<number, number> = {};
  let noCollapse = 0;

  for (const r of results) {
    if (r.collapseYear === null) {
      noCollapse++;
    } else {
      // Round to nearest even year for 2-yr binning
      const bin = Math.floor(r.collapseYear / 2) * 2;
      counts[bin] = (counts[bin] ?? 0) + 1;
    }
  }

  const bins = Object.keys(counts)
    .map(Number)
    .sort((a, b) => a - b);

  const maxCount = Math.max(...Object.values(counts));

  console.log('\n  ' + hRule());
  console.log('  COLLAPSE YEAR DISTRIBUTION  (2-year bins, n=' + totalIterations.toLocaleString() + ')');
  console.log('  ' + hRule());

  for (const bin of bins) {
    const count = counts[bin];
    const pct = ((count / totalIterations) * 100).toFixed(1);
    const b = bar(count, maxCount);
    console.log(
      `  ${bin}–${bin + 1}  ${rpad(b, BAR_MAX_WIDTH + 1)}  ${lpad(count.toString(), 5)} (${lpad(pct, 4)}%)`
    );
  }

  if (noCollapse > 0) {
    const pct = ((noCollapse / totalIterations) * 100).toFixed(1);
    console.log(`  No collapse ${rpad('', BAR_MAX_WIDTH + 1)}  ${lpad(noCollapse.toString(), 5)} (${lpad(pct, 4)}%)`);
  }

  console.log('  ' + hRule());
}

/**
 * Print key-year reserve fund table for the 3 scenarios.
 */
export function printReserveFundTable(report: SimulationReport): void {
  const KEY_YEARS = [2024, 2027, 2030, 2033, 2036, 2040, 2045, 2050, 2060, 2070, 2080];

  const pess = report.scenarioBreakdown.pessimistic;
  const base = report.scenarioBreakdown.baseline;
  const opti = report.scenarioBreakdown.optimistic;

  function getVal(
    scenario: typeof pess,
    year: number,
    field: 'reserveFund' | 'balance' | 'dependencyRatio'
  ): string {
    const s = scenario.keyYears.find(k => k.year === year);
    if (!s) return '   —  ';
    const v = s[field];
    if (field === 'dependencyRatio') return lpad(v.toFixed(2), 6);
    return lpad(v >= 0 ? `+${v.toFixed(1)}` : v.toFixed(1), 8);
  }

  console.log('\n  ' + hRule());
  console.log('  RESERVE FUND BY YEAR (€B)      [collapse: P5=' +
    (pess.collapseYear ?? '—') + '  P50=' +
    (base.collapseYear ?? '—') + '  P95=' +
    (opti.collapseYear ?? '—') + ']');
  console.log('  ' + hRule());
  console.log(`  ${'YEAR'.padEnd(6)}  ${'PESSIMISTIC (P5)'.padEnd(17)}  ${'BASELINE (P50)'.padEnd(15)}  OPTIMISTIC (P95)`);
  console.log('  ' + hRule('·'));

  for (const y of KEY_YEARS) {
    const p = getVal(pess, y, 'reserveFund');
    const b = getVal(base, y, 'reserveFund');
    const o = getVal(opti, y, 'reserveFund');
    console.log(`  ${String(y).padEnd(6)}  ${p.padEnd(17)}  ${b.padEnd(15)}  ${o}`);
  }
  console.log('  ' + hRule());
}

/**
 * Print dependency ratio table for the 3 scenarios.
 */
export function printDependencyRatioTable(report: SimulationReport): void {
  const KEY_YEARS = [2024, 2030, 2035, 2040, 2045, 2050, 2060, 2070, 2080];

  const pess = report.scenarioBreakdown.pessimistic;
  const base = report.scenarioBreakdown.baseline;
  const opti = report.scenarioBreakdown.optimistic;

  function depBar(val: number): string {
    // 0.5 = healthy, 1.0 = critical, 1.5+ = catastrophic
    const scaled = Math.min(val / 1.5, 1.0);
    const width = Math.round(scaled * 20);
    const filled = BLOCKS.repeat(width);
    const danger = val >= 1.0 ? ' ⚠' : val >= 0.75 ? ' !' : '  ';
    return rpad(filled, 20) + danger;
  }

  function getDepRatio(scenario: typeof pess, year: number): number | null {
    const s = scenario.keyYears.find(k => k.year === year);
    return s ? s.dependencyRatio : null;
  }

  console.log('\n  ' + hRule());
  console.log('  DEPENDENCY RATIO  (retirees / active workers)  ⚠ = critical ≥ 1.0');
  console.log('  ' + hRule());
  console.log(`  ${'YEAR'.padEnd(6)}  ${'P5'.padEnd(6)}  ${'P50'.padEnd(6)}  ${'P95'.padEnd(6)}  P50 TREND`);
  console.log('  ' + hRule('·'));

  for (const y of KEY_YEARS) {
    const dP = getDepRatio(pess, y);
    const dB = getDepRatio(base, y);
    const dO = getDepRatio(opti, y);
    const baseStr = dB !== null ? dB.toFixed(2) : ' —  ';
    const pessStr = dP !== null ? dP.toFixed(2) : ' —  ';
    const optiStr = dO !== null ? dO.toFixed(2) : ' —  ';
    const trend = dB !== null ? depBar(dB) : '';
    console.log(
      `  ${String(y).padEnd(6)}  ${pessStr.padEnd(6)}  ${baseStr.padEnd(6)}  ${optiStr.padEnd(6)}  ${trend}`
    );
  }
  console.log('  ' + hRule());
}

/**
 * Print retirement age and contribution rate table for the 3 scenarios. [IMP 1 + IMP 6]
 */
export function printImprovementsChart(report: SimulationReport): void {
  const KEY_YEARS = [2025, 2030, 2035, 2040, 2045, 2050, 2060, 2070, 2080];

  const pess = report.scenarioBreakdown.pessimistic;
  const base = report.scenarioBreakdown.baseline;
  const opti = report.scenarioBreakdown.optimistic;

  function getRetAge(scenario: typeof pess, year: number): string {
    const s = scenario.keyYears.find(k => k.year === year);
    if (!s) return '  —  ';
    return lpad(s.retirementAge.toFixed(1), 5);
  }

  function getContrib(scenario: typeof pess, year: number): string {
    const s = scenario.keyYears.find(k => k.year === year);
    if (!s) return '   —   ';
    return lpad((s.contributionRate * 100).toFixed(1) + '%', 7);
  }

  console.log('\n  ' + hRule());
  console.log('  RETIREMENT AGE & CONTRIBUTION RATE  [IMP 1: LE-linked age · IMP 6: political trigger]');
  console.log('  ' + hRule());
  console.log(`  ${'YEAR'.padEnd(6)}  ${'P5 Age'.padEnd(8)}  ${'P50 Age'.padEnd(9)}  ${'P95 Age'.padEnd(8)}  ${'P5 Rate'.padEnd(9)}  ${'P50 Rate'.padEnd(10)}  P95 Rate`);
  console.log('  ' + hRule('·'));

  for (const y of KEY_YEARS) {
    const rP = getRetAge(pess, y);
    const rB = getRetAge(base, y);
    const rO = getRetAge(opti, y);
    const cP = getContrib(pess, y);
    const cB = getContrib(base, y);
    const cO = getContrib(opti, y);
    console.log(`  ${String(y).padEnd(6)}  ${rP.padEnd(8)}  ${rB.padEnd(9)}  ${rO.padEnd(8)}  ${cP.padEnd(9)}  ${cB.padEnd(10)}  ${cO}`);
  }
  console.log('  ' + hRule());
}

/**
 * Print all ASCII visualizations in sequence.
 */
export function printAllASCIICharts(
  report: SimulationReport,
  results: IterationResult[]
): void {
  printCollapseHistogram(results, results.length);
  printReserveFundTable(report);
  printDependencyRatioTable(report);
  printImprovementsChart(report);
}
