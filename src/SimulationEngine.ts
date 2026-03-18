/**
 * SimulationEngine — Core Monte Carlo engine for the Spanish PAYG pension system.
 *
 * Mathematical Model (v2.0.0):
 * ──────────────────────────────
 * INCOME(t)   = EffectiveWorkers(t) × AvgContrib(t) × CurrentContribRate(t) + MEI_Revenue(t)
 * EXPENSES(t) = Retirees(t) × AvgPension(t)
 * BALANCE(t)  = INCOME(t) − EXPENSES(t)
 * FUND(t)     = FUND(t-1) + BALANCE(t) + (FUND>0 ? FUND × PortfolioReturn(t) : 0)
 *
 * v2 Actuarial Improvements:
 *   IMP 1: Retirement Age Elasticity — effectiveRetirementAge rises with LE
 *   IMP 2: TFP-Driven Wages — wageGrowth = max(0, tfpGrowth + cpi×0.4)
 *   IMP 3: Sustainability Factor — new pensions discounted by SF = initialLE/currentLE
 *   IMP 4: Stochastic Longevity — LE drifts randomly each year, mortality adjusts
 *   IMP 5: ALM Portfolio Returns — stochastic portfolio return correlated with GDP
 *   IMP 6: Political Feedback — contribution rate rises when SI < threshold
 *
 * Demographic dynamics (simplified cohort flow):
 *   ActiveWorkers(t) = ActiveWorkers(t-1) × (1 − dynamicRetirementRate − mortalityActive)
 *                    + newEntrants(t) + netMigration(t)
 *   Retirees(t)      = Retirees(t-1) × (1 − dynamicMortalityRetired)
 *                    + ActiveWorkers(t-1) × dynamicRetirementRate
 *
 * Collapse condition:
 *   Fund(t) ≤ 0  AND  |BALANCE(t)| / GDP(t) > collapseDeficitGDPRatio
 *
 * Sustainability Index (SI):
 *   SI(t) = INCOME_contributions(t) / EXPENSES_pensions(t)
 */

import { sampleYearlyShocks } from './stochastics';
import {
  BaseParameters,
  EconomyState,
  IterationResult,
} from './types';

const RETIREMENT_RATE             = 0.035;  // baseline fraction of active workers retiring per year
const MORTALITY_ACTIVE            = 0.006;  // mortality rate for active-age population
const MORTALITY_RETIRED           = 0.045;  // baseline mortality rate for retirees
const LABOR_FORCE_PARTICIPATION   = 0.68;   // fraction of migrants entering labor market
const WORKING_AGE_NEW_COHORT_RATE = 0.012;  // annual new entrants as fraction of active pool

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
   * Run a single Monte Carlo iteration. Each year's shocks come from the stochastic sampler.
   */
  runIteration(iterationIndex: number): IterationResult {
    const p = this.params;
    const yearlyStates: EconomyState[] = [];

    // --- Initial state ---
    let activeWorkers        = p.initialActiveWorkers;
    let retirees             = p.initialRetirees;
    let population           = p.initialPopulation;
    let gdp                  = p.initialGDP;
    let reserveFund          = p.initialReserveFund;
    let avgContribution      = p.initialAvgContribution;
    let avgPension           = p.initialAvgPension;
    let fertilityRate        = p.initialFertilityRate;
    let cumulativeInflation  = 1.0;
    let collapseYear: number | null = null;
    let isCollapsed = false;

    // v2 persistent state
    let lifeExpectancyAt65      = p.initialLifeExpectancyAt65;
    let currentContributionRate = p.contributionRate;

    for (let year = p.startYear; year <= p.endYear; year++) {

      // ── 1. Sample stochastic shocks ───────────────────────────────────────
      const shocks = sampleYearlyShocks({
        leMean:    p.leAnnualGainMean,
        leStddev:  p.leAnnualGainStddev,
        tfpMean:   p.tfpMeanGrowth,
        tfpStddev: p.tfpStddev,
      });

      const cpi       = shocks.cpi;
      const gdpGrowth = shocks.gdpGrowth;

      // ── 2. Cumulative inflation ───────────────────────────────────────────
      cumulativeInflation *= (1 + cpi);

      // ── 3. [IMP 4] Stochastic life expectancy update ──────────────────────
      lifeExpectancyAt65 = Math.max(
        p.initialLifeExpectancyAt65,
        lifeExpectancyAt65 + shocks.lifeExpectancyGain
      );

      // ── 4. [IMP 1] Dynamic retirement age & retirement rate ───────────────
      const leGain = lifeExpectancyAt65 - p.initialLifeExpectancyAt65;
      const effectiveRetirementAge = p.baseRetirementAge + leGain * p.retirementAge34Rule;
      const dynamicRetirementRate  = RETIREMENT_RATE * (p.baseRetirementAge / effectiveRetirementAge);

      // ── 5. [IMP 4] Dynamic retiree mortality — longer LE → lower annual mortality
      const dynamicMortalityRetired = MORTALITY_RETIRED * (p.initialLifeExpectancyAt65 / lifeExpectancyAt65);

      // ── 6. [IMP 3] Sustainability Factor for new pension entrants ─────────
      const sustainabilityFactor = Math.min(1.0, p.initialLifeExpectancyAt65 / lifeExpectancyAt65);

      // ── 7. Demographic update ─────────────────────────────────────────────
      fertilityRate = Math.max(0.8, fertilityRate + shocks.fertilityDelta);

      const newEntrants     = activeWorkers * WORKING_AGE_NEW_COHORT_RATE * (fertilityRate / p.initialFertilityRate);
      const migrationInflow = population * shocks.netMigrationRate * LABOR_FORCE_PARTICIPATION;

      // Save pre-update counts for pension blend (step 11)
      const newRetirees       = activeWorkers * dynamicRetirementRate;
      const survivingRetirees = retirees * (1 - dynamicMortalityRetired);

      activeWorkers = Math.max(1, activeWorkers * (1 - dynamicRetirementRate - MORTALITY_ACTIVE) + newEntrants + migrationInflow);
      retirees      = Math.max(0, survivingRetirees + newRetirees);
      population    = activeWorkers + retirees + population * 0.18;

      const dependencyRatio  = retirees / Math.max(activeWorkers, 0.001);
      const unemploymentRate = Math.max(0.04, 0.12 - gdpGrowth * 2);

      // ── 8. GDP & wages — [IMP 2] TFP-driven wage growth ──────────────────
      gdp             = gdp * (1 + gdpGrowth);
      const wageGrowth = Math.max(0, shocks.tfpGrowth + cpi * 0.4);
      avgContribution  = avgContribution * (1 + wageGrowth);

      // ── 9. Sustainability Index ───────────────────────────────────────────
      const effectiveWorkers   = activeWorkers * (1 - unemploymentRate);
      const sustainabilityIndex = (effectiveWorkers * avgContribution * currentContributionRate) /
                                  (Math.max(retirees, 0.001) * avgPension);
      const meiBonus = sustainabilityIndex > 1.02
        ? Math.min(0.005, (sustainabilityIndex - 1) * 0.1)
        : 0;

      // ── 10. [IMP 6] Political feedback — raise contribution rate if SI < threshold
      if (sustainabilityIndex < p.politicalTriggerSI) {
        currentContributionRate = Math.min(
          p.maxContributionRate,
          currentContributionRate + p.politicalContribIncrement
        );
      }

      // ── 11. [IMP 3] Pension blend — SF applied to new retirees only ───────
      const totalRetirees = survivingRetirees + newRetirees;
      if (totalRetirees > 0) {
        const existingPensionIndexed = avgPension * (1 + cpi + meiBonus);
        const newPensionIndexed      = avgPension * (1 + cpi) * sustainabilityFactor;
        avgPension = (survivingRetirees * existingPensionIndexed + newRetirees * newPensionIndexed) / totalRetirees;
      } else {
        avgPension = avgPension * (1 + cpi + meiBonus);
      }

      // ── 12. Annual income & expenses ─────────────────────────────────────
      // Convert millions × €/year → €B: divide by 1000
      const contributionIncome = (effectiveWorkers * 1_000_000 * avgContribution * currentContributionRate) / 1e9;
      const meiRevenue   = gdp * p.meiFraction;
      const annualIncome = contributionIncome + meiRevenue;

      const annualExpenses = (retirees * 1_000_000 * avgPension) / 1e9;
      const annualBalance  = annualIncome - annualExpenses;

      // ── 13. [IMP 5] ALM portfolio return on reserve fund ─────────────────
      const rho = p.portfolioGDPCorr;
      const portfolioReturn = Math.min(0.40, Math.max(-0.30,
        p.portfolioMu + rho * gdpGrowth + Math.sqrt(1 - rho * rho) * p.portfolioSigma * shocks.portfolioIdioShock
      ));
      const fundReturn = reserveFund > 0 ? reserveFund * portfolioReturn : 0;
      reserveFund = reserveFund + annualBalance + fundReturn;

      // ── 14. Collapse detection ────────────────────────────────────────────
      const deficitPctGDP = annualBalance < 0 ? Math.abs(annualBalance) / gdp : 0;
      if (!isCollapsed && reserveFund <= 0 && deficitPctGDP > p.collapseDeficitGDPRatio) {
        isCollapsed  = true;
        collapseYear = year;
        reserveFund  = 0;
      }
      if (isCollapsed) reserveFund = 0;

      // ── 15. Record state ──────────────────────────────────────────────────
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
        // v2 fields
        lifeExpectancyAt65,
        effectiveRetirementAge,
        dynamicRetirementRate,
        sustainabilityFactor,
        portfolioReturn,
        currentContributionRate,
        tfpGrowth: shocks.tfpGrowth,
        sustainabilityIndex,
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
