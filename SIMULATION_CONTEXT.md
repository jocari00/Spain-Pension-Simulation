# SIMULATION_CONTEXT.md — Spanish Pension Crash Simulator

**Project:** Spanish Pension System Crash Simulator (2024-2080)
**Version:** 2.0.0
**Last Updated:** 2026-03-18

---

## 1. PROJECT PURPOSE

Monte Carlo stochastic simulation of Spain's pay-as-you-go (PAYG/reparto) pension system.
Runs 10,000 iterations with stochastic macro variables to estimate the probability distribution
of the **Collapse Year** — defined as the year when the Fondo de Reserva hits zero AND the
annual deficit exceeds 5% of GDP simultaneously.

---

## 2. MATHEMATICAL MODEL (v2.0.0)

### 2.1 Core Annual Balance

```
INCOME(t)   = EffectiveWorkers(t) × AvgContrib(t) × CurrentContribRate(t) + MEI_Revenue(t)
EXPENSES(t) = Retirees(t) × AvgPension(t)
BALANCE(t)  = INCOME(t) − EXPENSES(t)
FUND(t)     = FUND(t-1) + BALANCE(t) + (FUND>0 ? FUND × PortfolioReturn(t) : 0)
```

Where:
- `EffectiveWorkers(t) = ActiveWorkers(t) × (1 − UnemploymentRate(t))`
- `MEI_Revenue(t) = GDP(t) × meiFraction`   (Mecanismo de Equidad Intergeneracional)
- `PortfolioReturn(t)` = stochastic, correlated with GDP [IMP 5] — replaces fixed 1.5%

### 2.2 Pension Indexation with Sustainability Factor [IMP 3]

```
AvgPension(t) = (survivingRetirees × avgPension(t-1) × (1 + CPI + MEI_bonus)
              +  newRetirees × avgPension(t-1) × (1 + CPI) × SF(t))
              / totalRetirees(t)
```

Where:
- `SF(t) = min(1.0, initialLE / currentLE)`  — reduces new pensions as longevity rises
- `MEI_bonus(t) = min(0.5%, max(0, (SI(t) − 1.02) × 10%))`

**Sustainability Index (SI):**
```
SI(t) = INCOME_contributions(t) / EXPENSES_pensions(t)
```

### 2.3 Demographic Dynamics

```
ActiveWorkers(t) = ActiveWorkers(t-1) × (1 − dynamicRetirementRate(t) − mortalityActive)
                 + newEntrants(t) + netMigration(t)

Retirees(t)      = Retirees(t-1) × (1 − dynamicMortalityRetired(t))
                 + ActiveWorkers(t-1) × dynamicRetirementRate(t)
```

Fixed rates (baseline):
| Parameter | Value | Notes |
|---|---|---|
| `RETIREMENT_RATE` | 3.5%/yr | Base fraction — modulated by IMP 1 |
| `MORTALITY_ACTIVE` | 0.6%/yr | Working-age mortality |
| `MORTALITY_RETIRED` | 4.5%/yr | Base retiree mortality — modulated by IMP 4 |
| `LABOR_FORCE_PARTICIPATION` | 68% | Fraction of migrants entering labor market |
| `WORKING_AGE_NEW_COHORT_RATE` | 1.2%/yr | New entrants from ~20-year-old birth cohorts |

### 2.4 IMP 1 — Retirement Age Elasticity

```
lifeExpectancyAt65(t) = lifeExpectancyAt65(t-1) + LE_gain_shock(t)    [floored at initial]
leGain(t)             = lifeExpectancyAt65(t) − initialLE
effectiveRetirementAge(t) = baseRetirementAge + leGain(t) × 0.75
dynamicRetirementRate(t)  = RETIREMENT_RATE × (baseRetirementAge / effectiveRetirementAge(t))
```

### 2.5 IMP 2 — TFP-Driven Wages

```
wageGrowth(t) = max(0, TFP_shock(t) + CPI(t) × 0.4)
AvgContrib(t) = AvgContrib(t-1) × (1 + wageGrowth(t))
```
Replaces v1 GDP-linked formula. Decouples productivity from headcount decline.

### 2.6 IMP 4 — Stochastic Longevity & Dynamic Mortality

```
dynamicMortalityRetired(t) = MORTALITY_RETIRED × (initialLE / lifeExpectancyAt65(t))
LE_gain_shock ~ N(0.10, 0.04), clipped [0.0, 0.25]
```

### 2.7 IMP 5 — ALM Portfolio Returns

```
PortfolioReturn(t) = clip(μ_p + ρ × gdpGrowth(t) + √(1−ρ²) × σ_p × ε_t, −0.30, +0.40)
```
Where μ_p=4.5%, σ_p=8%, ρ=0.40, ε_t ~ N(0,1) independent.

### 2.8 IMP 6 — Political Feedback Loop

```
if SI(t) < 0.85:
    currentContribRate(t) = min(0.35, currentContribRate(t-1) + 0.005)
```

### 2.9 Collapse Detection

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
| LE Annual Gain | N(μ,σ) | 0.10 yr | 0.04 yr | 0.0 | 0.25 | INE mortality trend [IMP 4] |
| TFP Growth | N(μ,σ) | 0.5% | 0.3% | -0.5% | 1.5% | BdE historical [IMP 2] |
| Portfolio Idio Shock | N(0,1) | — | 1.0 | uncapped | uncapped | ALM component [IMP 5] |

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
| LE at 65 | 20.4 years | INE 2024 [IMP 1/4] |
| Base Retirement Age | 66.5 years | Spain 2024 legal |
| 3/4 LE Rule | 0.75 | LE gain fraction to ret. age [IMP 1] |
| TFP Mean Growth | 0.5% | BdE historical [IMP 2] |
| Portfolio μ | 4.5% | 50/50 bond-equity historical [IMP 5] |
| Portfolio σ | 8.0% | historical volatility [IMP 5] |
| Portfolio-GDP ρ | 0.40 | equity risk premium [IMP 5] |
| Political SI Trigger | 0.85 | Pacto de Toledo threshold [IMP 6] |
| Contrib Increment | +0.5pp/yr | political response [IMP 6] |
| Max Contrib Rate | 35% | hard cap [IMP 6] |

---

## 5. FILE ARCHITECTURE

```
Spain-Pension-Simulation/
├── src/
│   ├── index.ts              # Entry point, progress bar, output
│   ├── SimulationEngine.ts   # Core PAYG engine + 6 actuarial improvements
│   ├── ReportGenerator.ts    # Aggregation, percentiles, scenario summaries
│   ├── ASCIICharts.ts        # Terminal visualizations + improvements table
│   ├── HTMLReportGenerator.ts # 6-chart HTML report (Charts 5+6: ret age, contrib)
│   ├── stochastics.ts        # Box-Muller sampling, 7 stochastic variables
│   ├── config.ts             # Spain 2024 calibrated parameters (28 total)
│   └── types.ts              # EconomyState (24 fields), SimulationReport interfaces
├── SIMULATION_CONTEXT.md     # This file — project memory bank
├── simulation_report.json    # Generated output (not committed)
├── simulation_report.html    # Interactive HTML report with 6 Chart.js charts
├── package.json
├── tsconfig.json
└── .gitignore
```

---

## 6. OUTPUT FORMAT

`simulation_report.json` contains:
- `metadata`: run info, modelVersion: "2.0.0"
- `collapseStats`: P5/P50/P95 collapse years, % iterations that collapsed, mean
- `reserveFundStats`: P5/P50/P95 final reserve fund at 2080
- `scenarioBreakdown`: pessimistic/baseline/optimistic with key year snapshots
  - keyYears now include: `retirementAge` and `contributionRate` per scenario
- `improvements`: 6 actuarial improvements, all prefixed `[IMPLEMENTED v2]`

---

## 7. ACTUARIAL IMPROVEMENTS — ALL IMPLEMENTED IN v2.0.0

| # | Title | Complexity | Impact |
|---|---|---|---|
| 1 | Retirement Age Elasticity (LE-linked) | Medium | Delays collapse 5-15yr |
| 2 | Total Factor Productivity per worker | Medium | Maintains wages during contraction |
| 3 | Pension Sustainability Factor (SF) | Medium | Limits new pension growth |
| 4 | Stochastic Longevity (LE drift + dynamic mortality) | High | Wider P5/P95 spread |
| 5 | Stochastic Asset Returns (ALM portfolio) | High | 4.5% vs 1.5% fixed return |
| 6 | Political Feedback Loop (contrib rate triggers) | Low | Shows reform effect |

---

## 8. PROGRESS LOG

| Date | Milestone | Status |
|---|---|---|
| 2026-03-18 | Git init, .gitignore, package.json, tsconfig.json | ✅ Done |
| 2026-03-18 | types.ts, stochastics.ts, config.ts | ✅ Done |
| 2026-03-18 | SimulationEngine.ts (PAYG core + Monte Carlo) | ✅ Done |
| 2026-03-18 | ReportGenerator.ts (percentiles + scenarios) | ✅ Done |
| 2026-03-18 | index.ts (entry point + CLI progress) | ✅ Done |
| 2026-03-18 | ASCIICharts.ts, HTMLReportGenerator.ts | ✅ Done |
| 2026-03-18 | SIMULATION_CONTEXT.md | ✅ Done |
| 2026-03-18 | v2.0.0: 6 actuarial improvements implemented | ✅ Done |

---

## 9. KEY RESULTS COMPARISON

| Metric | v1.0.0 | v2.0.0 (expected) |
|---|---|---|
| Collapse P5 | 2033 | ~2035-2038 |
| Collapse P50 | 2037 | ~2040-2050 |
| Collapse P95 | 2046 | ~2055-2070 |
| P5/P95 spread | 13 yr | wider (LE uncertainty) |
| Main drivers | dependency ratio, reserve depletion | same + LE, TFP, portfolio variance |

---

*This file is the project's memory bank. Update after every significant model change.*
