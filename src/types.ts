/**
 * Core type definitions for the Spanish Pension Crash Simulator.
 * All monetary values are in billions of euros (€B) unless noted.
 * All rates are decimal fractions (0.03 = 3%).
 */

export interface BaseParameters {
  // --- Demographic ---
  startYear: number;
  endYear: number;
  initialPopulation: number;        // millions
  initialActiveWorkers: number;     // millions
  initialRetirees: number;          // millions
  initialFertilityRate: number;     // children per woman
  initialMortalityImprovement: number; // annual life expectancy gain (years)
  initialNetMigration: number;      // millions per year

  // --- Economic ---
  initialGDP: number;               // €B
  initialGDPGrowthRate: number;     // decimal
  initialUnemploymentRate: number;  // decimal
  initialCPI: number;               // decimal (annual inflation)

  // --- Pension System ---
  initialReserveFund: number;       // €B (Fondo de Reserva)
  initialAvgContribution: number;   // €/year per active worker
  initialAvgPension: number;        // €/year per retiree
  contributionRate: number;         // % of wage going to Social Security
  meiFraction: number;              // MEI revenue as fraction of GDP

  // --- Life Expectancy / Retirement (IMP 1 & 4) ---
  initialLifeExpectancyAt65: number; // years (LE at 65, INE 2024 ≈ 20.4)
  baseRetirementAge: number;         // legal retirement age (Spain 2024 = 66.5)
  retirementAge34Rule: number;       // fraction of LE gain passed to retirement age (0.75)
  leAnnualGainMean: number;          // mean LE years gained per year
  leAnnualGainStddev: number;        // stddev of LE annual gain

  // --- Total Factor Productivity (IMP 2) ---
  tfpMeanGrowth: number;             // mean annual TFP growth
  tfpStddev: number;                 // TFP volatility

  // --- Asset-Liability Management / Portfolio (IMP 5) ---
  portfolioMu: number;               // mean annual return on reserve fund
  portfolioSigma: number;            // annual volatility of portfolio
  portfolioGDPCorr: number;          // correlation of portfolio return to GDP growth

  // --- Political Feedback (IMP 6) ---
  politicalTriggerSI: number;        // SI threshold triggering contribution rate increase
  politicalContribIncrement: number; // contribution rate increase per year when triggered
  maxContributionRate: number;       // hard cap on contribution rate

  // --- Collapse thresholds ---
  collapseDeficitGDPRatio: number;  // e.g. 0.05 = deficit > 5% GDP
}

export interface EconomyState {
  year: number;
  iteration: number;

  // Demographics
  population: number;               // millions
  activeWorkers: number;            // millions
  retirees: number;                 // millions
  dependencyRatio: number;          // retirees / activeWorkers
  netMigration: number;             // millions (stochastic)
  fertilityRate: number;

  // Economy
  gdp: number;                      // €B
  gdpGrowthRate: number;            // decimal (stochastic)
  unemploymentRate: number;         // decimal
  cpi: number;                      // decimal (stochastic)
  cumulativeInflation: number;      // index, base 1.0 at start

  // Pension finances
  reserveFund: number;              // €B
  avgContribution: number;          // €/year (nominal)
  avgPension: number;               // €/year (nominal, CPI-indexed)
  annualIncome: number;             // €B
  annualExpenses: number;           // €B
  annualBalance: number;            // €B
  meiRevenue: number;               // €B

  // v2 — Actuarial improvements
  lifeExpectancyAt65: number;       // current LE at age 65 (years) (IMP 4)
  effectiveRetirementAge: number;   // retirement age after LE adjustment (IMP 1)
  dynamicRetirementRate: number;    // retirement rate adjusted for effective age (IMP 1)
  sustainabilityFactor: number;     // SF = initialLE / currentLE, ≤ 1.0 (IMP 3)
  portfolioReturn: number;          // stochastic annual return on reserve fund (IMP 5)
  currentContributionRate: number;  // may rise via political trigger (IMP 6)
  tfpGrowth: number;                // TFP shock this year (IMP 2)
  sustainabilityIndex: number;      // SI = income / expenses ratio

  // Status flags
  isCollapsed: boolean;
  collapseYear: number | null;
}

export interface IterationResult {
  iteration: number;
  collapseYear: number | null;
  finalReserveFund: number;         // €B at end of simulation
  finalDeficitPctGDP: number;       // at end or collapse year
  yearlyStates: EconomyState[];
}

export interface PercentileStats {
  p5: number | null;    // 5th percentile collapse year
  p50: number | null;   // median collapse year
  p95: number | null;   // 95th percentile collapse year
  pctCollapsed: number; // % of iterations that collapsed
  mean: number | null;
}

export interface SimulationReport {
  metadata: {
    title: string;
    generatedAt: string;
    iterations: number;
    simulationPeriod: string;
    modelVersion: string;
  };
  collapseStats: PercentileStats;
  reserveFundStats: {
    p5_finalFund: number;
    p50_finalFund: number;
    p95_finalFund: number;
  };
  scenarioBreakdown: {
    optimistic: ScenarioSummary;   // p95 — late/no collapse
    baseline:   ScenarioSummary;   // p50
    pessimistic: ScenarioSummary;  // p5  — earliest collapse
  };
  improvements: ImprovementSuggestion[];
}

export interface ScenarioSummary {
  label: string;
  collapseYear: number | null;
  keyYears: Array<{
    year: number;
    reserveFund: number;
    balance: number;
    dependencyRatio: number;
    retirementAge: number;
    contributionRate: number;
  }>;
}

export interface ImprovementSuggestion {
  id: number;
  title: string;
  rationale: string;
  complexity: 'low' | 'medium' | 'high';
}
