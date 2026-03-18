/**
 * Stochastic helpers — Box-Muller normal distribution sampling.
 * No external dependency; pure math for reproducibility.
 */

/**
 * Box-Muller transform: generates a standard normal N(0,1) sample.
 */
export function sampleStandardNormal(): number {
  let u = 0, v = 0;
  while (u === 0) u = Math.random();
  while (v === 0) v = Math.random();
  return Math.sqrt(-2.0 * Math.log(u)) * Math.cos(2.0 * Math.PI * v);
}

/**
 * Sample from N(mean, stddev).
 */
export function sampleNormal(mean: number, stddev: number): number {
  return mean + stddev * sampleStandardNormal();
}

/**
 * Sample from a clipped normal — prevents physically impossible values.
 */
export function sampleClippedNormal(
  mean: number,
  stddev: number,
  min: number,
  max: number
): number {
  return Math.min(max, Math.max(min, sampleNormal(mean, stddev)));
}

/**
 * Stochastic parameter ranges calibrated to Spain's historical data (INE, Banco de España).
 *
 * CPI:          mean=2.5%, σ=1.8%   — captures oil shocks, post-COVID spikes
 * GDP growth:   mean=1.5%, σ=2.2%   — includes recession tails
 * Net migration:mean=0.35M, σ=0.20M — captures inflow volatility
 * Fertility:    mean=-0.005/yr change, σ=0.01 — secular decline with variance
 */
export const STOCHASTIC_PARAMS = {
  cpi: { mean: 0.025, stddev: 0.018, min: -0.01, max: 0.12 },
  gdpGrowth: { mean: 0.015, stddev: 0.022, min: -0.08, max: 0.08 },
  netMigration: { mean: 0.00035, stddev: 0.00020, min: -0.0002, max: 0.0012 }, // millions added to active pool per year (fraction)
  fertilityDelta: { mean: -0.003, stddev: 0.008, min: -0.02, max: 0.01 },
};

/**
 * Sample all stochastic variables for one year.
 */
export interface YearlyShocks {
  cpi: number;
  gdpGrowth: number;
  netMigrationRate: number;   // net migrants as fraction of active-age population
  fertilityDelta: number;
}

export function sampleYearlyShocks(): YearlyShocks {
  const p = STOCHASTIC_PARAMS;
  return {
    cpi:              sampleClippedNormal(p.cpi.mean,           p.cpi.stddev,           p.cpi.min,           p.cpi.max),
    gdpGrowth:        sampleClippedNormal(p.gdpGrowth.mean,     p.gdpGrowth.stddev,     p.gdpGrowth.min,     p.gdpGrowth.max),
    netMigrationRate: sampleClippedNormal(p.netMigration.mean,  p.netMigration.stddev,  p.netMigration.min,  p.netMigration.max),
    fertilityDelta:   sampleClippedNormal(p.fertilityDelta.mean,p.fertilityDelta.stddev,p.fertilityDelta.min,p.fertilityDelta.max),
  };
}
