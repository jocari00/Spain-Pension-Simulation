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
 * LE gain:      mean=0.10 yr/yr, σ=0.04 — life expectancy trend (INE)
 * TFP:          mean=0.5%, σ=0.3%   — productivity shocks (BdE)
 */
export const STOCHASTIC_PARAMS = {
  cpi: { mean: 0.025, stddev: 0.018, min: -0.01, max: 0.12 },
  gdpGrowth: { mean: 0.015, stddev: 0.022, min: -0.08, max: 0.08 },
  netMigration: { mean: 0.00035, stddev: 0.00020, min: -0.0002, max: 0.0012 },
  fertilityDelta: { mean: -0.003, stddev: 0.008, min: -0.02, max: 0.01 },
  leGain: { mean: 0.10, stddev: 0.04, min: 0.0, max: 0.25 },
  tfp: { mean: 0.005, stddev: 0.003, min: -0.005, max: 0.015 },
};

/**
 * Sample all stochastic variables for one year.
 * Callers can pass overrides for LE and TFP params (e.g. from BaseParameters).
 */
export interface YearlyShocks {
  cpi: number;
  gdpGrowth: number;
  netMigrationRate: number;    // net migrants as fraction of active-age population
  fertilityDelta: number;
  lifeExpectancyGain: number;  // years of LE gained this year (IMP 4)
  tfpGrowth: number;           // TFP productivity shock (IMP 2)
  portfolioIdioShock: number;  // idiosyncratic N(0,1) shock for portfolio (IMP 5)
}

export interface ShockOverrides {
  leMean?: number;
  leStddev?: number;
  tfpMean?: number;
  tfpStddev?: number;
}

export function sampleYearlyShocks(overrides?: ShockOverrides): YearlyShocks {
  const p = STOCHASTIC_PARAMS;
  const leMean    = overrides?.leMean    ?? p.leGain.mean;
  const leStddev  = overrides?.leStddev  ?? p.leGain.stddev;
  const tfpMean   = overrides?.tfpMean   ?? p.tfp.mean;
  const tfpStddev = overrides?.tfpStddev ?? p.tfp.stddev;

  return {
    cpi:                sampleClippedNormal(p.cpi.mean,           p.cpi.stddev,           p.cpi.min,           p.cpi.max),
    gdpGrowth:          sampleClippedNormal(p.gdpGrowth.mean,     p.gdpGrowth.stddev,     p.gdpGrowth.min,     p.gdpGrowth.max),
    netMigrationRate:   sampleClippedNormal(p.netMigration.mean,  p.netMigration.stddev,  p.netMigration.min,  p.netMigration.max),
    fertilityDelta:     sampleClippedNormal(p.fertilityDelta.mean, p.fertilityDelta.stddev, p.fertilityDelta.min, p.fertilityDelta.max),
    lifeExpectancyGain: sampleClippedNormal(leMean,  leStddev,  p.leGain.min, p.leGain.max),
    tfpGrowth:          sampleClippedNormal(tfpMean, tfpStddev, p.tfp.min,    p.tfp.max),
    portfolioIdioShock: sampleStandardNormal(),
  };
}
