/**
 * Spain 2024 calibrated base parameters.
 *
 * Sources:
 *  - INE (Instituto Nacional de Estadística): population, demographics
 *  - Banco de España: GDP, unemployment, reserve fund
 *  - Seguridad Social: pension system financials (Presupuesto SS 2024)
 *  - Eurostat: CPI, fertility rate
 */

import { BaseParameters } from './types';

export const SPAIN_2024_PARAMS: BaseParameters = {
  // ── Simulation horizon ────────────────────────────────────────────────────
  startYear: 2024,
  endYear:   2080,

  // ── Demographics (INE 2024) ───────────────────────────────────────────────
  initialPopulation:       47.4,   // millions (INE padron 2024)
  initialActiveWorkers:    20.9,   // millions (EPA Q4 2023 — employed)
  initialRetirees:         10.1,   // millions (SS pensionistas jubilación 2024)
  initialFertilityRate:    1.16,   // children per woman (INE 2022 — among lowest in EU)
  initialMortalityImprovement: 0.15, // years of life expectancy gained per year
  initialNetMigration:     0.00035, // fraction of pop (approx 200k net/year / 47M pop)

  // ── Macroeconomy (Banco de España 2024) ──────────────────────────────────
  initialGDP:          1_460,  // €B (GDP Spain 2024 estimate)
  initialGDPGrowthRate: 0.022, // 2.2% baseline (BdE forecast 2024)
  initialUnemploymentRate: 0.117, // 11.7% (EPA Q4 2023)
  initialCPI:           0.027, // 2.7% (INE Dec 2023)

  // ── Pension System (Seguridad Social 2024) ────────────────────────────────
  initialReserveFund:    5.2,    // €B (Fondo de Reserva — depleted from ~€66B peak in 2011)
  initialAvgContribution: 26_400, // €/year per active worker (avg SS cotization basis)
  initialAvgPension:     12_800, // €/year (avg jubilación pension 2024, ~1,067€/month)
  contributionRate:      0.2835, // 28.35% (employer + employee SS contribution)
  meiFraction:           0.0003, // MEI ~ 0.03% of GDP (Mecanismo Equidad Intergeneracional 2023)

  // ── Life Expectancy / Retirement (IMP 1 & 4) ─────────────────────────────
  initialLifeExpectancyAt65: 20.4,  // years (INE 2024 — Spain LE at 65)
  baseRetirementAge:          66.5, // Spain 2024 legal retirement age
  retirementAge34Rule:        0.75, // 3/4 of LE gain passed to retirement age
  leAnnualGainMean:           0.10, // mean years LE gained per year (historical INE trend)
  leAnnualGainStddev:         0.04, // stddev of annual LE gain

  // ── Total Factor Productivity (IMP 2) ────────────────────────────────────
  tfpMeanGrowth: 0.005, // 0.5% mean TFP growth (Banco de España historical)
  tfpStddev:     0.003, // volatility of TFP shocks

  // ── Asset-Liability Management / Portfolio (IMP 5) ───────────────────────
  portfolioMu:      0.045, // 4.5% mean annual return (50/50 bond-equity historically)
  portfolioSigma:   0.08,  // 8% annual volatility
  portfolioGDPCorr: 0.40,  // correlation with GDP growth (equity risk premium)

  // ── Political Feedback (IMP 6) ────────────────────────────────────────────
  politicalTriggerSI:        0.85, // SI < 0.85 triggers contribution rate increase
  politicalContribIncrement: 0.005, // +0.5pp per year when triggered
  maxContributionRate:       0.35, // hard cap at 35%

  // ── Collapse threshold ────────────────────────────────────────────────────
  collapseDeficitGDPRatio: 0.05, // structural deficit > 5% of GDP with zero reserves
};

export const SIMULATION_ITERATIONS = 10_000;
