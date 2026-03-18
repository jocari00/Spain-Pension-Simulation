# SIMULATION_CONTEXT.md — Spanish Pension Crash Simulator

**Project:** Spanish Pension System Crash Simulator (2024-2080)
**Version:** 1.0.0
**Last Updated:** 2026-03-18

---

## 1. PROJECT PURPOSE

Monte Carlo stochastic simulation of Spain's pay-as-you-go (PAYG/reparto) pension system.
Runs 10,000 iterations with stochastic macro variables to estimate the probability distribution
of the **Collapse Year** — defined as the year when the Fondo de Reserva hits zero AND the
annual deficit exceeds 5% of GDP simultaneously.

---

## 2. MATHEMATICAL MODEL

### 2.1 Core Annual Balance

```
INCOME(t)   = EffectiveWorkers(t) × AvgContribution(t) × ContributionRate + MEI_Revenue(t)
EXPENSES(t) = Retirees(t) × AvgPension(t)
BALANCE(t)  = INCOME(t) − EXPENSES(t)
FUND(t)     = FUND(t-1) + BALANCE(t) + FUND(t-1) × RiskFreeRate
```

Where:
- `EffectiveWorkers(t) = ActiveWorkers(t) × (1 − UnemploymentRate(t))`
- `MEI_Revenue(t) = GDP(t) × meiFraction`   (Mecanismo de Equidad Intergeneracional)
- `RiskFreeRate = 1.5%` (Spanish bond yield approximation)

### 2.2 Pension Indexation

```
AvgPension(t) = AvgPension(t-1) × (1 + CPI(t) + MEI_bonus(t))
```

Where `MEI_bonus(t) = min(0.5%, max(0, (SI(t) − 1.02) × 10%))`

**Sustainability Index (SI):**
```
SI(t) = INCOME_contributions(t) / EXPENSES_pensions(t)
```
SI > 1 → system in surplus; SI < 1 → structural deficit

### 2.3 Demographic Dynamics

```
ActiveWorkers(t) = ActiveWorkers(t-1) × (1 − retirementRate − mortalityActive)
                 + newEntrants(t) + netMigration(t)

Retirees(t)      = Retirees(t-1) × (1 − mortalityRetired)
                 + ActiveWorkers(t-1) × retirementRate

newEntrants(t)   = ActiveWorkers(t-1) × WORKING_AGE_NEW_COHORT_RATE × (fertility/fertility_base)
netMigration(t)  = Population(t-1) × netMigrationRate × laborForceParticipation
```

Fixed rates:
| Parameter | Value | Notes |
|---|---|---|
| `retirementRate` | 3.5%/yr | Fraction of active workers retiring annually |
| `mortalityActive` | 0.6%/yr | Working-age mortality |
| `mortalityRetired` | 4.5%/yr | Age-adjusted retiree mortality |
| `laborForceParticipation` | 68% | Fraction of migrants entering labor market |
| `WORKING_AGE_NEW_COHORT_RATE` | 1.2%/yr | New entrants from ~20-year-old birth cohorts |

### 2.4 Wage & GDP Dynamics

```
GDP(t)           = GDP(t-1) × (1 + gdpGrowth(t))         [stochastic]
AvgContrib(t)    = AvgContrib(t-1) × (1 + wageGrowth(t))
wageGrowth(t)    = max(0, gdpGrowth(t) × 0.6 + CPI(t) × 0.4)
```

Unemployment approximated by Okun's Law:
```
unemployment(t) = max(4%, 12% − gdpGrowth(t) × 2)
```

### 2.5 Collapse Detection

```
Collapsed = FUND(t) ≤ 0  AND  |BALANCE(t)| / GDP(t) > 5%
```

---

## 3. STOCHASTIC FACTORS (Monte Carlo)

All stochastic draws use Box-Muller Normal Distribution sampling.

| Variable | Distribution | Mean | Std Dev | Clip Min | Clip Max | Source |
|---|---|---|---|---|---|---|
| CPI (inflation) | N(μ,σ) | 2.5% | 1.8% | -1% | 12% | INE historical 1980-2023 |
| GDP Growth | N(μ,σ) | 1.5% | 2.2% | -8% | 8% | Banco de España |
| Net Migration Rate | N(μ,σ) | 0.035% | 0.020% | -0.02% | 0.12% | INE Estadística Migración |
| Fertility Delta | N(μ,σ) | -0.003 | 0.008 | -0.02 | +0.01 | INE ENR |

---

## 4. SPAIN 2024 BASE PARAMETERS

| Parameter | Value | Source |
|---|---|---|
| Population | 47.4M | INE padrón 2024 |
| Active Workers | 20.9M | EPA Q4 2023 (employed) |
| Retirees | 10.1M | SS pensionistas jubilación |
| Fertility Rate | 1.16 children/woman | INE 2022 (EU lowest) |
| GDP | €1,460B | BdE estimate 2024 |
| GDP Growth (base) | 2.2% | BdE forecast |
| Unemployment | 11.7% | EPA Q4 2023 |
| CPI (base) | 2.7% | INE Dec 2023 |
| Reserve Fund | €5.2B | Fondo de Reserva (depleted from €66B peak 2011) |
| Avg Contribution | €26,400/yr | SS cotization basis |
| Avg Pension | €12,800/yr | ~€1,067/month |
| Contribution Rate | 28.35% | employer + employee SS |
| MEI Fraction | 0.03% of GDP | MEI 2023 legislation |

---

## 5. FILE ARCHITECTURE

```
Spain-Pension-Simulation/
├── src/
│   ├── index.ts              # Entry point, progress bar, output
│   ├── SimulationEngine.ts   # Core PAYG engine + onSystemCritical() hook
│   ├── ReportGenerator.ts    # Aggregation, percentiles, scenario summaries
│   ├── stochastics.ts        # Box-Muller sampling, parameter ranges
│   ├── config.ts             # Spain 2024 calibrated parameters
│   └── types.ts              # EconomyState, IterationResult, SimulationReport interfaces
├── SIMULATION_CONTEXT.md     # This file — project memory bank
├── simulation_report.json    # Generated output (not committed)
├── package.json
├── tsconfig.json
└── .gitignore
```

---

## 6. OUTPUT FORMAT

`simulation_report.json` contains:
- `metadata`: run info
- `collapseStats`: P5/P50/P95 collapse years, % iterations that collapsed, mean
- `reserveFundStats`: P5/P50/P95 final reserve fund at 2080
- `scenarioBreakdown`: pessimistic/baseline/optimistic with key year snapshots
- `improvements`: 6 actuarially-grounded model improvement suggestions

---

## 7. IMPROVEMENT SUGGESTIONS (v1.0 → v2.0)

| # | Title | Complexity |
|---|---|---|
| 1 | Retirement Age Elasticity (life expectancy linked) | Medium |
| 2 | Total Factor Productivity per worker | Medium |
| 3 | Pension Sustainability Factor (SF) | Medium |
| 4 | Age-Cohort Stochastic Mortality (Lee-Carter model) | High |
| 5 | Stochastic Asset Returns (ALM for reserve fund) | High |
| 6 | Political Feedback Loop (contribution rate reform triggers) | Low |

---

## 8. PROGRESS LOG

| Date | Milestone | Status |
|---|---|---|
| 2026-03-18 | Git init, .gitignore, package.json, tsconfig.json | ✅ Done |
| 2026-03-18 | types.ts, stochastics.ts, config.ts | ✅ Done |
| 2026-03-18 | SimulationEngine.ts (PAYG core + Monte Carlo) | ✅ Done |
| 2026-03-18 | ReportGenerator.ts (percentiles + scenarios) | ✅ Done |
| 2026-03-18 | index.ts (entry point + CLI progress) | ✅ Done |
| 2026-03-18 | SIMULATION_CONTEXT.md | ✅ Done |

---

## 9. KNOWN LIMITATIONS (v1.0)

1. **Flat mortality rates** — no age-cohort tables; all retirees have same mortality
2. **No retirement age dynamics** — fixed 3.5% retirement rate regardless of policy
3. **Single-cohort pension** — all pensions indexed uniformly (no new vs. existing pension split)
4. **No TFP** — productivity growth bundled into GDP, not separated per worker
5. **No interest rate cycle** — reserve fund earns fixed 1.5% throughout 2024-2080
6. **Simplified Okun's Law** — unemployment mechanical, no hysteresis

---

*This file is the project's memory bank. Update after every significant model change.*
