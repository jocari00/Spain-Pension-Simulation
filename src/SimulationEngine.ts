/**
 * SimulationEngine — Core Monte Carlo engine for the Spanish PAYG pension system.
 *
 * Mathematical Model:
 * ──────────────────
 * INCOME(t)   = ActiveWorkers(t) × AvgWage(t) × ContributionRate + MEI_Revenue(t)
 * EXPENSES(t) = Retirees(t) × AvgPension(t) × (1 + CPI(t))
 * BALANCE(t)  = INCOME(t) − EXPENSES(t)
 * FUND(t)     = FUND(t-1) + BALANCE(t) + FUND(t-1) × RiskFreeRate
 *
 * Demographic dynamics (simplified cohort flow):
 *   ActiveWorkers(t) = ActiveWorkers(t-1) × (1 − retirementRate − mortalityRate_active)
 *                    + new_entrants(t) + netMigration(t)
 *   Retirees(t)      = Retirees(t-1) × (1 − mortalityRate_retired)
 *                    + ActiveWorkers(t-1) × retirementRate
 *
 * Collapse condition:
 *   Fund(t) ≤ 0  AND  |BALANCE(t)| / GDP(t) > collapseDeficitGDPRatio
 *
 * Sustainability Index (SI):
 *   SI(t) = INCOME(t) / EXPENSES(t)   — ratio < 1 means structural deficit
 */

import { sampleYearlyShocks } from './stochastics';
import {
  BaseParameters,
  EconomyState,
  IterationResult,
} from './types';

const RISK_FREE_RATE = 0.015;     // annual return on reserve fund (Spanish bonds ~1.5%)
const RETIREMENT_RATE = 0.035;    // fraction of active workers retiring per year
const MORTALITY_ACTIVE = 0.006;   // mortality rate for active-age population
const MORTALITY_RETIRED = 0.045;  // higher mortality for retirees (age-adjusted)
const LABOR_FORCE_PARTICIPATION = 0.68; // fraction of working-age entering labor market
const WORKING_AGE_NEW_COHORT_RATE = 0.012; // annual new entrants as fraction of active pool (births 20yrs ago)

export class SimulationEngine {
  private params: BaseParameters;

  constructor(params: BaseParameters) {
    this.params = params;
  }

  /**
   * onSystemCritical — Hook for future OpenClaw integration.
   * Called when the pension fund collapses in a given iteration.
   */
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  onSystemCritical(_state: EconomyState): void {
    // Future: trigger OpenClaw alert, real-time dashboard update, etc.
  }

  /**
   * Run a single deterministic iteration using the provided shock sequence.
   * Each year's shocks come from the stochastic sampler.
   */
  runIteration(iterationIndex: number): IterationResult {
    const p = this.params;
    const yearlyStates: EconomyState[] = [];

    // --- Initial state ---
    let activeWorkers   = p.initialActiveWorkers;    // millions
    let retirees        = p.initialRetirees;          // millions
    let population      = p.initialPopulation;        // millions
    let gdp             = p.initialGDP;               // €B
    let reserveFund     = p.initialReserveFund;       // €B
    let avgContribution = p.initialAvgContribution;   // €/year
    let avgPension      = p.initialAvgPension;        // €/year
    let fertilityRate   = p.initialFertilityRate;
    let cumulativeInflation = 1.0;
    let collapseYear: number | null = null;
    let isCollapsed = false;

    for (let year = p.startYear; year <= p.endYear; year++) {
      const shocks = sampleYearlyShocks();

      // ── 1. Stochastic macro variables ─────────────────────────────────────
      const cpi       = shocks.cpi;
      const gdpGrowth = shocks.gdpGrowth;
      cumulativeInflation *= (1 + cpi);

      // ── 2. Demographic update ──────────────────────────────────────────────
      fertilityRate = Math.max(0.8, fertilityRate + shocks.fertilityDelta);

      // New labor market entrants (births ~20 years ago, approximated by fertility)
      const newEntrants = activeWorkers * WORKING_AGE_NEW_COHORT_RATE * (fertilityRate / p.initialFertilityRate);
      // Net migration contributes to active workforce (assume working-age migrants)
      const migrationInflow = population * shocks.netMigrationRate * LABOR_FORCE_PARTICIPATION;

      const newRetirees = activeWorkers * RETIREMENT_RATE;
      activeWorkers = Math.max(1, activeWorkers * (1 - RETIREMENT_RATE - MORTALITY_ACTIVE) + newEntrants + migrationInflow);
      retirees      = Math.max(0, retirees * (1 - MORTALITY_RETIRED) + newRetirees);
      population    = activeWorkers + retirees + population * 0.18; // ~18% children/inactive

      const dependencyRatio = retirees / Math.max(activeWorkers, 0.001);
      const unemploymentRate = Math.max(0.04, 0.12 - gdpGrowth * 2); // Okun's-law approximation

      // ── 3. GDP & wages ────────────────────────────────────────────────────
      gdp = gdp * (1 + gdpGrowth);
      // Average wage grows with GDP per worker productivity + CPI
      const avgWage = avgContribution / p.contributionRate;
      const wageGrowth = Math.max(0, gdpGrowth * 0.6 + cpi * 0.4); // partial pass-through
      avgContribution = avgContribution * (1 + wageGrowth);

      // ── 4. Pension indexation (CPI-linked, MEI in boom years) ────────────
      // MEI (Mecanismo de Equidad Intergeneracional): supplements CPI indexation
      const sustainabilityIndex = (activeWorkers * avgContribution * p.contributionRate) /
                                  (retirees * avgPension);
      const meiBonus = sustainabilityIndex > 1.02 ? Math.min(0.005, (sustainabilityIndex - 1) * 0.1) : 0;
      avgPension = avgPension * (1 + cpi + meiBonus);

      // ── 5. Annual income & expenses ───────────────────────────────────────
      const effectiveWorkers = activeWorkers * (1 - unemploymentRate);
      // Convert millions × €/year → €B: divide by 1000
      const contributionIncome = (effectiveWorkers * 1_000_000 * avgContribution * p.contributionRate) / 1e9;
      const meiRevenue = gdp * p.meiFraction;
      const annualIncome = contributionIncome + meiRevenue;

      const annualExpenses = (retirees * 1_000_000 * avgPension) / 1e9;

      const annualBalance = annualIncome - annualExpenses;

      // ── 6. Reserve fund dynamics ──────────────────────────────────────────
      const fundReturn = reserveFund > 0 ? reserveFund * RISK_FREE_RATE : 0;
      reserveFund = reserveFund + annualBalance + fundReturn;

      // ── 7. Collapse detection ─────────────────────────────────────────────
      const deficitPctGDP = annualBalance < 0 ? Math.abs(annualBalance) / gdp : 0;
      if (!isCollapsed && reserveFund <= 0 && deficitPctGDP > p.collapseDeficitGDPRatio) {
        isCollapsed = true;
        collapseYear = year;
        reserveFund = 0; // floor
      }
      if (isCollapsed) reserveFund = 0;

      const state: EconomyState = {
        year,
        iteration: iterationIndex,
        population,
        activeWorkers,
        retirees,
        dependencyRatio,
        netMigration: migrationInflow,
        fertilityRate,
        gdp,
        gdpGrowthRate: gdpGrowth,
        unemploymentRate,
        cpi,
        cumulativeInflation,
        reserveFund,
        avgContribution,
        avgPension,
        annualIncome,
        annualExpenses,
        annualBalance,
        meiRevenue,
        isCollapsed,
        collapseYear,
      };

      yearlyStates.push(state);

      if (isCollapsed) {
        this.onSystemCritical(state);
        // Continue to track severity post-collapse
      }
    }

    const lastState = yearlyStates[yearlyStates.length - 1];
    return {
      iteration: iterationIndex,
      collapseYear,
      finalReserveFund: lastState.reserveFund,
      finalDeficitPctGDP: lastState.annualBalance < 0
        ? Math.abs(lastState.annualBalance) / lastState.gdp
        : 0,
      yearlyStates,
    };
  }
}
