/**
 * ReportGenerator — Aggregates Monte Carlo results into a structured report.
 *
 * Statistical methodology:
 *  - Collapse years are collected from all iterations that DO collapse.
 *  - Percentiles (p5, p50, p95) are computed over the distribution of collapse years.
 *  - p5 = earliest 5% of collapses (pessimistic scenario)
 *  - p50 = median collapse year (baseline scenario)
 *  - p95 = 95th percentile = latest collapse (optimistic scenario, or no collapse)
 *
 * Scenario representative iterations are chosen as those whose collapse year is
 * closest to the corresponding percentile value.
 */

import * as fs from 'fs';
import {
  IterationResult,
  PercentileStats,
  SimulationReport,
  ScenarioSummary,
  ImprovementSuggestion,
} from './types';

const KEY_YEARS = [2025, 2030, 2035, 2040, 2045, 2050, 2060, 2070, 2080];

export class ReportGenerator {
  private results: IterationResult[];
  private totalIterations: number;

  constructor(results: IterationResult[], totalIterations: number) {
    this.results = results;
    this.totalIterations = totalIterations;
  }

  private percentile(sortedArr: number[], p: number): number {
    if (sortedArr.length === 0) return NaN;
    const idx = (p / 100) * (sortedArr.length - 1);
    const lower = Math.floor(idx);
    const upper = Math.ceil(idx);
    if (lower === upper) return sortedArr[lower];
    return sortedArr[lower] + (idx - lower) * (sortedArr[upper] - sortedArr[lower]);
  }

  private computeCollapseStats(): PercentileStats {
    const collapseYears = this.results
      .filter(r => r.collapseYear !== null)
      .map(r => r.collapseYear as number)
      .sort((a, b) => a - b);

    if (collapseYears.length === 0) {
      return { p5: null, p50: null, p95: null, pctCollapsed: 0, mean: null };
    }

    const pctCollapsed = (collapseYears.length / this.totalIterations) * 100;
    return {
      p5:  Math.round(this.percentile(collapseYears, 5)),
      p50: Math.round(this.percentile(collapseYears, 50)),
      p95: Math.round(this.percentile(collapseYears, 95)),
      pctCollapsed: parseFloat(pctCollapsed.toFixed(1)),
      mean: parseFloat((collapseYears.reduce((a,b)=>a+b,0)/collapseYears.length).toFixed(1)),
    };
  }

  private computeReserveFundStats() {
    const funds = this.results.map(r => r.finalReserveFund).sort((a,b)=>a-b);
    return {
      p5_finalFund:  parseFloat(this.percentile(funds, 5).toFixed(2)),
      p50_finalFund: parseFloat(this.percentile(funds, 50).toFixed(2)),
      p95_finalFund: parseFloat(this.percentile(funds, 95).toFixed(2)),
    };
  }

  /**
   * Find the iteration whose collapse year is closest to the target year.
   * If targetYear is null, find the iteration with the largest final reserve fund.
   */
  private findRepresentativeIteration(targetYear: number | null): IterationResult {
    if (targetYear === null) {
      return this.results.reduce((best, r) =>
        r.finalReserveFund > best.finalReserveFund ? r : best
      );
    }
    return this.results.reduce((best, r) => {
      const diffBest = best.collapseYear !== null ? Math.abs(best.collapseYear - targetYear) : Infinity;
      const diffCurr = r.collapseYear   !== null ? Math.abs(r.collapseYear - targetYear)   : Infinity;
      return diffCurr < diffBest ? r : best;
    });
  }

  private buildScenarioSummary(label: string, result: IterationResult): ScenarioSummary {
    const keyYearStates = KEY_YEARS.map(y => {
      const state = result.yearlyStates.find(s => s.year === y);
      if (!state) return null;
      return {
        year: y,
        reserveFund: parseFloat(state.reserveFund.toFixed(2)),
        balance: parseFloat(state.annualBalance.toFixed(2)),
        dependencyRatio: parseFloat(state.dependencyRatio.toFixed(3)),
      };
    }).filter((s): s is NonNullable<typeof s> => s !== null);

    return {
      label,
      collapseYear: result.collapseYear,
      keyYears: keyYearStates,
    };
  }

  private getImprovements(): ImprovementSuggestion[] {
    return [
      {
        id: 1,
        title: 'Retirement Age Elasticity',
        rationale: 'Model the dynamic adjustment of retirement age (currently fixed at ~66) ' +
          'as a function of life expectancy improvements. Each year life expectancy rises by 0.1 years, ' +
          'the effective retirement age could increase by 0.075 years (3/4 rule). ' +
          'This directly reduces the RETIREMENT_RATE and increases active workers, ' +
          'strongly delaying collapse by 5–15 years in median scenarios.',
        complexity: 'medium',
      },
      {
        id: 2,
        title: 'Total Factor Productivity (TFP) per Worker',
        rationale: 'Current model uses a fixed contribution-per-worker growth tied to GDP. ' +
          'A TFP component (driven by R&D spending, digitalization, human capital accumulation) ' +
          'would decouple wage growth from headcount decline — crucial as Spain ages. ' +
          'Model as: AvgWage(t) = AvgWage(t-1) × (1 + TFP_growth + CPI). ' +
          'Historical Spanish TFP ≈ 0.3–0.7% per year (Banco de España data).',
        complexity: 'medium',
      },
      {
        id: 3,
        title: 'Pension Benefit Reforms (Sustainability Factor)',
        rationale: 'Spain\'s 2011 reform introduced a Sustainability Factor (SF) that adjusts ' +
          'initial pension benefits based on life expectancy at retirement. ' +
          'Implement SF(t) = e0_base / e0(t) where e0 is life expectancy at 65. ' +
          'New pensions would be reduced as longevity increases, partially offsetting ' +
          'the cost spiral. This is already in Spanish law but suspended since 2019.',
        complexity: 'medium',
      },
      {
        id: 4,
        title: 'Age-Cohort Mortality Tables (Stochastic Longevity Risk)',
        rationale: 'Current model uses a flat MORTALITY_RETIRED rate. Real actuarial models ' +
          'use age-specific mortality tables (e.g. PERM/F 2000-P from UNESPA). ' +
          'Stochastic longevity risk (unexpected improvements in survival) is the #1 underestimated ' +
          'liability in defined-benefit pension systems. Implement a Lee-Carter mortality model ' +
          'with its own stochastic k(t) drift component.',
        complexity: 'high',
      },
      {
        id: 5,
        title: 'Interest Rate & Asset Liability Management',
        rationale: 'The reserve fund currently earns a fixed 1.5% risk-free rate. ' +
          'In reality, fund managers allocate across asset classes (bonds, equities, real estate). ' +
          'Model the fund return as a stochastic process: R(t) ~ N(μ_portfolio, σ_portfolio) ' +
          'correlated with GDP growth (equity risk premium). A 50/50 bond-equity split ' +
          'has μ ≈ 4.5%, σ ≈ 8% historically — significantly different from 1.5% fixed.',
        complexity: 'high',
      },
      {
        id: 6,
        title: 'Political Feedback Loop (Contribution Rate Reforms)',
        rationale: 'When the Sustainability Index drops below a threshold (e.g. 0.85), ' +
          'model an automatic or politically triggered increase in contribution rates ' +
          '(e.g. +0.5pp per year). This captures the real-world policy response and shows ' +
          'how reform timing affects collapse probability. Spain\'s PACTO DE TOLEDO provides ' +
          'a framework for such triggers.',
        complexity: 'low',
      },
    ];
  }

  generate(): SimulationReport {
    const collapseStats = this.computeCollapseStats();
    const reserveFundStats = this.computeReserveFundStats();

    const pessimisticIter  = this.findRepresentativeIteration(collapseStats.p5);
    const baselineIter     = this.findRepresentativeIteration(collapseStats.p50);
    const optimisticIter   = this.findRepresentativeIteration(collapseStats.p95);

    return {
      metadata: {
        title: 'Spanish Pension System Crash Simulator — Monte Carlo Report',
        generatedAt: new Date().toISOString(),
        iterations: this.totalIterations,
        simulationPeriod: '2024–2080',
        modelVersion: '1.0.0',
      },
      collapseStats,
      reserveFundStats,
      scenarioBreakdown: {
        pessimistic: this.buildScenarioSummary('Pessimistic (P5)', pessimisticIter),
        baseline:    this.buildScenarioSummary('Baseline (P50)',   baselineIter),
        optimistic:  this.buildScenarioSummary('Optimistic (P95)', optimisticIter),
      },
      improvements: this.getImprovements(),
    };
  }

  writeToFile(report: SimulationReport, outputPath: string): void {
    fs.writeFileSync(outputPath, JSON.stringify(report, null, 2), 'utf-8');
    console.log(`\n✅ Report written to: ${outputPath}`);
  }
}
