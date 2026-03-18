/**
 * HTMLReportGenerator — Self-contained HTML report with Chart.js visualizations.
 *
 * Charts produced:
 *   1. Collapse Year Distribution — histogram of when the fund fails across 10k runs
 *   2. Reserve Fund Fan Chart    — P5/P25/P50/P75/P95 envelope over 2024-2080
 *   3. Dependency Ratio          — 3 scenario lines (P5/P50/P95 representative runs)
 *   4. Annual Balance            — 3 scenario lines showing income-expense gap
 *   5. Effective Retirement Age  — 3 scenario lines showing LE-driven age rise [IMP 1]
 *   6. Contribution Rate         — 3 scenario lines + 35% cap dashed line [IMP 6]
 *
 * All data is embedded inline (no external data calls after load).
 * Chart.js loaded from CDN.
 */

import * as fs from 'fs';
import { IterationResult, SimulationReport } from './types';

interface YearlyBand {
  year: number;
  p5: number;
  p25: number;
  p50: number;
  p75: number;
  p95: number;
}

type ScenarioLine = Array<{ year: number; value: number }>;

export class HTMLReportGenerator {
  private results: IterationResult[];
  private report: SimulationReport;
  private years: number[];

  constructor(results: IterationResult[], report: SimulationReport) {
    this.results = results;
    this.report = report;
    this.years = results[0].yearlyStates.map(s => s.year);
  }

  private pct(sorted: number[], p: number): number {
    if (sorted.length === 0) return 0;
    const idx = (p / 100) * (sorted.length - 1);
    const lo = Math.floor(idx), hi = Math.ceil(idx);
    return lo === hi ? sorted[lo] : sorted[lo] + (idx - lo) * (sorted[hi] - sorted[lo]);
  }

  /** Compute P5/P25/P50/P75/P95 band for a numeric field across all iterations, per year. */
  private computeBand(field: 'reserveFund' | 'annualBalance' | 'dependencyRatio'): YearlyBand[] {
    return this.years.map((year, yi) => {
      const vals = this.results
        .map(r => r.yearlyStates[yi][field] as number)
        .sort((a, b) => a - b);
      return {
        year,
        p5:  parseFloat(this.pct(vals, 5).toFixed(3)),
        p25: parseFloat(this.pct(vals, 25).toFixed(3)),
        p50: parseFloat(this.pct(vals, 50).toFixed(3)),
        p75: parseFloat(this.pct(vals, 75).toFixed(3)),
        p95: parseFloat(this.pct(vals, 95).toFixed(3)),
      };
    });
  }

  /** Extract a named field from a representative scenario's yearly states. */
  private extractScenarioLine(
    scenarioKey: 'pessimistic' | 'baseline' | 'optimistic',
    field: 'reserveFund' | 'annualBalance' | 'dependencyRatio' | 'effectiveRetirementAge' | 'currentContributionRate'
  ): ScenarioLine {
    const scenario = this.report.scenarioBreakdown[scenarioKey];
    const collapseTarget = scenario.collapseYear;

    let rep: IterationResult;
    if (collapseTarget === null) {
      rep = this.results.reduce((best, r) =>
        r.finalReserveFund > best.finalReserveFund ? r : best
      );
    } else {
      rep = this.results.reduce((best, r) => {
        const dBest = best.collapseYear !== null ? Math.abs(best.collapseYear - collapseTarget) : Infinity;
        const dCurr = r.collapseYear   !== null ? Math.abs(r.collapseYear   - collapseTarget) : Infinity;
        return dCurr < dBest ? r : best;
      });
    }

    return rep.yearlyStates.map(s => ({
      year: s.year,
      value: parseFloat((s[field] as number).toFixed(4)),
    }));
  }

  /** Collapse year histogram — count per year. */
  private collapseHistogram(): Array<{ year: number; count: number }> {
    const counts: Record<number, number> = {};
    for (const r of this.results) {
      if (r.collapseYear !== null) {
        counts[r.collapseYear] = (counts[r.collapseYear] ?? 0) + 1;
      }
    }
    return Object.keys(counts)
      .map(Number)
      .sort((a, b) => a - b)
      .map(year => ({ year, count: counts[year] }));
  }

  generate(outputPath: string): void {
    const cs = this.report.collapseStats;
    const rf = this.report.reserveFundStats;
    const n  = this.results.length;

    const reserveBand  = this.computeBand('reserveFund');
    const balanceBand  = this.computeBand('annualBalance');
    const depRatioBand = this.computeBand('dependencyRatio');
    const histogram    = this.collapseHistogram();

    const pessReserve = this.extractScenarioLine('pessimistic', 'reserveFund');
    const baseReserve = this.extractScenarioLine('baseline',    'reserveFund');
    const optiReserve = this.extractScenarioLine('optimistic',  'reserveFund');

    const pessBalance = this.extractScenarioLine('pessimistic', 'annualBalance');
    const baseBalance = this.extractScenarioLine('baseline',    'annualBalance');
    const optiBalance = this.extractScenarioLine('optimistic',  'annualBalance');

    const pessDepRatio = this.extractScenarioLine('pessimistic', 'dependencyRatio');
    const baseDepRatio = this.extractScenarioLine('baseline',    'dependencyRatio');
    const optiDepRatio = this.extractScenarioLine('optimistic',  'dependencyRatio');

    const pessRetAge = this.extractScenarioLine('pessimistic', 'effectiveRetirementAge');
    const baseRetAge = this.extractScenarioLine('baseline',    'effectiveRetirementAge');
    const optiRetAge = this.extractScenarioLine('optimistic',  'effectiveRetirementAge');

    const pessContrib = this.extractScenarioLine('pessimistic', 'currentContributionRate');
    const baseContrib = this.extractScenarioLine('baseline',    'currentContributionRate');
    const optiContrib = this.extractScenarioLine('optimistic',  'currentContributionRate');

    const embeddedData = JSON.stringify({
      years: this.years,
      iterations: n,
      collapseStats: cs,
      reserveFundStats: rf,
      histogram,
      reserveBand,
      balanceBand,
      depRatioBand,
      scenarios: {
        pessimistic: { reserve: pessReserve, balance: pessBalance, depRatio: pessDepRatio, retAge: pessRetAge, contrib: pessContrib },
        baseline:    { reserve: baseReserve, balance: baseBalance, depRatio: baseDepRatio, retAge: baseRetAge, contrib: baseContrib },
        optimistic:  { reserve: optiReserve, balance: optiBalance, depRatio: optiDepRatio, retAge: optiRetAge, contrib: optiContrib },
      },
      improvements: this.report.improvements,
      generatedAt: this.report.metadata.generatedAt,
    });

    const html = this.buildHTML(embeddedData);
    fs.writeFileSync(outputPath, html, 'utf-8');
    console.log(`  HTML report  → ${outputPath}`);
  }

  private buildHTML(embeddedData: string): string {
    return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Spain Pension Crash Simulator — Report v2.0.0</title>
  <script src="https://cdn.jsdelivr.net/npm/chart.js@4.4.2/dist/chart.umd.min.js"></script>
  <style>
    :root {
      --bg:       #0b0e14;
      --surface:  #131720;
      --border:   #1e2535;
      --text:     #e2e8f0;
      --muted:    #64748b;
      --red:      #f87171;
      --orange:   #fb923c;
      --yellow:   #facc15;
      --green:    #4ade80;
      --blue:     #60a5fa;
      --purple:   #a78bfa;
      --cyan:     #22d3ee;
    }
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      background: var(--bg);
      color: var(--text);
      font-family: 'Segoe UI', system-ui, -apple-system, sans-serif;
      font-size: 14px;
      line-height: 1.6;
      padding: 32px 24px;
      max-width: 1400px;
      margin: 0 auto;
    }
    header {
      border-bottom: 1px solid var(--border);
      padding-bottom: 20px;
      margin-bottom: 28px;
    }
    header h1 {
      font-size: 22px;
      font-weight: 600;
      letter-spacing: -0.3px;
      color: var(--text);
    }
    header p {
      color: var(--muted);
      font-size: 13px;
      margin-top: 4px;
    }
    .tag {
      display: inline-block;
      background: var(--border);
      color: var(--muted);
      border-radius: 4px;
      padding: 2px 8px;
      font-size: 11px;
      margin-right: 6px;
      margin-top: 8px;
    }
    .tag-v2 {
      background: #1a2744;
      color: var(--blue);
    }

    /* ── Stats Cards ─────────────────────────────────────────── */
    .stats-grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(160px, 1fr));
      gap: 14px;
      margin-bottom: 28px;
    }
    .stat-card {
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: 10px;
      padding: 16px 18px;
    }
    .stat-card .label {
      font-size: 11px;
      color: var(--muted);
      text-transform: uppercase;
      letter-spacing: 0.6px;
      margin-bottom: 6px;
    }
    .stat-card .value {
      font-size: 26px;
      font-weight: 700;
      font-variant-numeric: tabular-nums;
    }
    .stat-card .sub {
      font-size: 11px;
      color: var(--muted);
      margin-top: 3px;
    }
    .red    { color: var(--red); }
    .orange { color: var(--orange); }
    .yellow { color: var(--yellow); }
    .green  { color: var(--green); }
    .blue   { color: var(--blue); }
    .muted  { color: var(--muted); }

    /* ── Charts Grid ─────────────────────────────────────────── */
    .charts-grid {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 20px;
      margin-bottom: 28px;
    }
    @media (max-width: 900px) { .charts-grid { grid-template-columns: 1fr; } }

    .chart-card {
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: 10px;
      padding: 20px 22px;
    }
    .chart-card h3 {
      font-size: 13px;
      font-weight: 600;
      color: var(--text);
      margin-bottom: 4px;
    }
    .chart-card p {
      font-size: 11px;
      color: var(--muted);
      margin-bottom: 16px;
    }
    .chart-wrapper {
      position: relative;
      height: 280px;
    }

    /* ── Improvements ────────────────────────────────────────── */
    .improvements h2 {
      font-size: 15px;
      font-weight: 600;
      margin-bottom: 14px;
      border-top: 1px solid var(--border);
      padding-top: 22px;
    }
    .imp-grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(340px, 1fr));
      gap: 14px;
    }
    .imp-card {
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: 10px;
      padding: 16px 18px;
    }
    .imp-card .imp-header {
      display: flex;
      align-items: center;
      gap: 10px;
      margin-bottom: 8px;
    }
    .imp-card .imp-id {
      background: var(--border);
      color: var(--blue);
      font-size: 11px;
      font-weight: 700;
      border-radius: 4px;
      padding: 2px 7px;
      min-width: 26px;
      text-align: center;
    }
    .imp-card .imp-title {
      font-size: 13px;
      font-weight: 600;
    }
    .badge {
      margin-left: auto;
      border-radius: 4px;
      padding: 1px 8px;
      font-size: 10px;
      font-weight: 600;
      text-transform: uppercase;
      letter-spacing: 0.4px;
    }
    .badge-low    { background: #14532d; color: var(--green); }
    .badge-medium { background: #78350f; color: var(--yellow); }
    .badge-high   { background: #450a0a; color: var(--red); }
    .imp-card p { font-size: 12px; color: var(--muted); line-height: 1.55; }

    footer {
      text-align: center;
      color: var(--muted);
      font-size: 11px;
      margin-top: 32px;
      padding-top: 16px;
      border-top: 1px solid var(--border);
    }
  </style>
</head>
<body>

<header>
  <h1>Spanish Pension System Crash Simulator</h1>
  <p>Monte Carlo PAYG Model · 2024–2080 · v2.0.0 — 6 Actuarial Improvements</p>
  <span class="tag">10,000 iterations</span>
  <span class="tag">Box-Muller stochastics</span>
  <span class="tag">CPI · GDP · Migration · Fertility</span>
  <span class="tag tag-v2">IMP1: LE-linked retirement age</span>
  <span class="tag tag-v2">IMP2: TFP wages</span>
  <span class="tag tag-v2">IMP3: Sustainability Factor</span>
  <span class="tag tag-v2">IMP4: Stochastic longevity</span>
  <span class="tag tag-v2">IMP5: ALM portfolio</span>
  <span class="tag tag-v2">IMP6: Political feedback</span>
</header>

<div class="stats-grid" id="statsGrid"></div>

<div class="charts-grid">
  <div class="chart-card">
    <h3>Collapse Year Distribution</h3>
    <p>How many of the 10,000 iterations collapse in each year — shows the probability mass of the crisis window</p>
    <div class="chart-wrapper"><canvas id="histChart"></canvas></div>
  </div>
  <div class="chart-card">
    <h3>Reserve Fund (Fondo de Reserva) — Fan Chart</h3>
    <p>P5/P25/P50/P75/P95 envelope across all iterations. Lines = P5 / P50 / P95 representative scenarios</p>
    <div class="chart-wrapper"><canvas id="reserveChart"></canvas></div>
  </div>
  <div class="chart-card">
    <h3>Dependency Ratio — 3 Scenarios</h3>
    <p>Retirees ÷ Active Workers. Ratio ≥ 1.0 = structural insolvency. Red line marks the critical threshold</p>
    <div class="chart-wrapper"><canvas id="depChart"></canvas></div>
  </div>
  <div class="chart-card">
    <h3>Annual Balance — 3 Scenarios (€B / year)</h3>
    <p>Income minus pension expenses per year. Persistent negative values drain the reserve fund</p>
    <div class="chart-wrapper"><canvas id="balanceChart"></canvas></div>
  </div>
  <div class="chart-card">
    <h3>Effective Retirement Age — 3 Scenarios [IMP 1]</h3>
    <p>Retirement age rises as life expectancy increases (3/4 rule). Reduces retirement rate, extends active worker pool</p>
    <div class="chart-wrapper"><canvas id="retAgeChart"></canvas></div>
  </div>
  <div class="chart-card">
    <h3>Contribution Rate — 3 Scenarios [IMP 6]</h3>
    <p>Rate rises by +0.5pp/yr when Sustainability Index &lt; 0.85 (political trigger). Dashed line = 35% hard cap</p>
    <div class="chart-wrapper"><canvas id="contribChart"></canvas></div>
  </div>
</div>

<div class="improvements">
  <h2>Actuarial Improvements — Implemented in v2.0.0</h2>
  <div class="imp-grid" id="impGrid"></div>
</div>

<footer id="footer"></footer>

<script>
const RAW = ${embeddedData};

// ── Chart.js global defaults ────────────────────────────────────────────────
Chart.defaults.color = '#64748b';
Chart.defaults.borderColor = '#1e2535';
Chart.defaults.font.family = "'Segoe UI', system-ui, sans-serif";
Chart.defaults.font.size = 11;

const labels = RAW.years;
const toY = d => d.value;

// ── Stat cards ──────────────────────────────────────────────────────────────
const cs = RAW.collapseStats;
const rf = RAW.reserveFundStats;
const cards = [
  { label: 'Collapse P5 (Pessimistic)',  value: cs.p5  ?? '—', sub: 'Earliest 5% of scenarios',  cls: 'red' },
  { label: 'Collapse P50 (Baseline)',    value: cs.p50 ?? '—', sub: 'Median scenario',            cls: 'orange' },
  { label: 'Collapse P95 (Optimistic)',  value: cs.p95 ?? '—', sub: 'Latest 5% of scenarios',     cls: 'yellow' },
  { label: '% Scenarios Collapse',       value: cs.pctCollapsed + '%', sub: 'Out of ' + RAW.iterations.toLocaleString() + ' runs', cls: 'red' },
  { label: 'Reserve Fund P50 at 2080',  value: '€' + rf.p50_finalFund + 'B', sub: 'Median final fund',         cls: 'muted' },
  { label: 'Reserve Fund P95 at 2080',  value: '€' + rf.p95_finalFund + 'B', sub: 'Best-case final fund',      cls: 'green' },
];
const statsGrid = document.getElementById('statsGrid');
cards.forEach(c => {
  statsGrid.innerHTML += \`
    <div class="stat-card">
      <div class="label">\${c.label}</div>
      <div class="value \${c.cls}">\${c.value}</div>
      <div class="sub">\${c.sub}</div>
    </div>\`;
});

// ── Chart 1: Collapse Histogram ──────────────────────────────────────────────
new Chart(document.getElementById('histChart'), {
  type: 'bar',
  data: {
    labels: RAW.histogram.map(d => d.year),
    datasets: [{
      label: 'Collapses',
      data: RAW.histogram.map(d => d.count),
      backgroundColor: ctx => {
        const y = RAW.histogram[ctx.dataIndex]?.year ?? 0;
        if (y <= cs.p5)  return 'rgba(248,113,113,0.85)';
        if (y <= cs.p50) return 'rgba(251,146,60,0.75)';
        if (y <= cs.p95) return 'rgba(250,204,21,0.65)';
        return 'rgba(74,222,128,0.55)';
      },
      borderWidth: 0,
      borderRadius: 2,
    }]
  },
  options: {
    responsive: true, maintainAspectRatio: false,
    plugins: {
      legend: { display: false },
      tooltip: {
        callbacks: {
          label: ctx => \` \${ctx.parsed.y.toLocaleString()} collapses (\${((ctx.parsed.y/RAW.iterations)*100).toFixed(1)}%)\`
        }
      }
    },
    scales: {
      x: { grid: { color: '#1e2535' }, ticks: { maxTicksLimit: 10 } },
      y: { grid: { color: '#1e2535' }, title: { display: true, text: 'Number of iterations' } }
    }
  }
});

// ── Chart 2: Reserve Fund Fan ────────────────────────────────────────────────
const rb = RAW.reserveBand;
new Chart(document.getElementById('reserveChart'), {
  type: 'line',
  data: {
    labels,
    datasets: [
      // Fan bands (filled between)
      {
        label: 'P95 band',
        data: rb.map(d => d.p95),
        borderColor: 'transparent',
        backgroundColor: 'rgba(96,165,250,0.08)',
        fill: '+1', pointRadius: 0, tension: 0.3,
      },
      {
        label: 'P75 band',
        data: rb.map(d => d.p75),
        borderColor: 'transparent',
        backgroundColor: 'rgba(96,165,250,0.10)',
        fill: '+1', pointRadius: 0, tension: 0.3,
      },
      {
        label: 'P25 band',
        data: rb.map(d => d.p25),
        borderColor: 'transparent',
        backgroundColor: 'rgba(96,165,250,0.10)',
        fill: '+1', pointRadius: 0, tension: 0.3,
      },
      {
        label: 'P5 band',
        data: rb.map(d => d.p5),
        borderColor: 'transparent',
        backgroundColor: 'rgba(96,165,250,0.08)',
        fill: false, pointRadius: 0, tension: 0.3,
      },
      // Scenario lines
      { label: 'Pessimistic (P5)',  data: RAW.scenarios.pessimistic.reserve.map(toY), borderColor: '#f87171', borderWidth: 1.5, pointRadius: 0, tension: 0.3, fill: false },
      { label: 'Baseline (P50)',    data: RAW.scenarios.baseline.reserve.map(toY),    borderColor: '#60a5fa', borderWidth: 2,   pointRadius: 0, tension: 0.3, fill: false },
      { label: 'Optimistic (P95)', data: RAW.scenarios.optimistic.reserve.map(toY),  borderColor: '#4ade80', borderWidth: 1.5, pointRadius: 0, tension: 0.3, fill: false },
    ]
  },
  options: {
    responsive: true, maintainAspectRatio: false,
    interaction: { mode: 'index', intersect: false },
    plugins: {
      legend: { display: true, labels: { filter: i => i.datasetIndex >= 4, boxWidth: 12 } },
      tooltip: { callbacks: { label: ctx => \` \${ctx.dataset.label}: €\${ctx.parsed.y.toFixed(1)}B\` } }
    },
    scales: {
      x: { grid: { color: '#1e2535' }, ticks: { maxTicksLimit: 10 } },
      y: { grid: { color: '#1e2535' }, title: { display: true, text: '€B' } }
    }
  }
});

// ── Chart 3: Dependency Ratio ────────────────────────────────────────────────
new Chart(document.getElementById('depChart'), {
  type: 'line',
  data: {
    labels,
    datasets: [
      { label: 'Critical threshold (1.0)', data: labels.map(() => 1.0), borderColor: 'rgba(248,113,113,0.5)', borderDash: [5,4], borderWidth: 1, pointRadius: 0, fill: false },
      { label: 'Pessimistic (P5)',  data: RAW.scenarios.pessimistic.depRatio.map(toY), borderColor: '#f87171', borderWidth: 1.5, pointRadius: 0, tension: 0.3, fill: false },
      { label: 'Baseline (P50)',    data: RAW.scenarios.baseline.depRatio.map(toY),    borderColor: '#60a5fa', borderWidth: 2,   pointRadius: 0, tension: 0.3, fill: false },
      { label: 'Optimistic (P95)', data: RAW.scenarios.optimistic.depRatio.map(toY),  borderColor: '#4ade80', borderWidth: 1.5, pointRadius: 0, tension: 0.3, fill: false },
    ]
  },
  options: {
    responsive: true, maintainAspectRatio: false,
    interaction: { mode: 'index', intersect: false },
    plugins: {
      legend: { display: true, labels: { boxWidth: 12 } },
      tooltip: { callbacks: { label: ctx => \` \${ctx.dataset.label}: \${ctx.parsed.y.toFixed(3)}\` } }
    },
    scales: {
      x: { grid: { color: '#1e2535' }, ticks: { maxTicksLimit: 10 } },
      y: { grid: { color: '#1e2535' }, title: { display: true, text: 'Retirees / Active Workers' }, min: 0.4 }
    }
  }
});

// ── Chart 4: Annual Balance ──────────────────────────────────────────────────
new Chart(document.getElementById('balanceChart'), {
  type: 'line',
  data: {
    labels,
    datasets: [
      { label: 'Zero line', data: labels.map(() => 0), borderColor: 'rgba(100,116,139,0.4)', borderDash: [5,4], borderWidth: 1, pointRadius: 0, fill: false },
      { label: 'Pessimistic (P5)',  data: RAW.scenarios.pessimistic.balance.map(toY), borderColor: '#f87171', borderWidth: 1.5, pointRadius: 0, tension: 0.3, fill: false },
      { label: 'Baseline (P50)',    data: RAW.scenarios.baseline.balance.map(toY),    borderColor: '#60a5fa', borderWidth: 2,   pointRadius: 0, tension: 0.3, fill: false },
      { label: 'Optimistic (P95)', data: RAW.scenarios.optimistic.balance.map(toY),  borderColor: '#4ade80', borderWidth: 1.5, pointRadius: 0, tension: 0.3, fill: false },
    ]
  },
  options: {
    responsive: true, maintainAspectRatio: false,
    interaction: { mode: 'index', intersect: false },
    plugins: {
      legend: { display: true, labels: { filter: i => i.datasetIndex > 0, boxWidth: 12 } },
      tooltip: { callbacks: { label: ctx => \` \${ctx.dataset.label}: €\${ctx.parsed.y.toFixed(1)}B/yr\` } }
    },
    scales: {
      x: { grid: { color: '#1e2535' }, ticks: { maxTicksLimit: 10 } },
      y: { grid: { color: '#1e2535' }, title: { display: true, text: '€B / year' } }
    }
  }
});

// ── Chart 5: Effective Retirement Age [IMP 1] ────────────────────────────────
new Chart(document.getElementById('retAgeChart'), {
  type: 'line',
  data: {
    labels,
    datasets: [
      { label: 'Base (66.5)', data: labels.map(() => 66.5), borderColor: 'rgba(100,116,139,0.4)', borderDash: [5,4], borderWidth: 1, pointRadius: 0, fill: false },
      { label: 'Pessimistic (P5)',  data: RAW.scenarios.pessimistic.retAge.map(toY), borderColor: '#f87171', borderWidth: 1.5, pointRadius: 0, tension: 0.3, fill: false },
      { label: 'Baseline (P50)',    data: RAW.scenarios.baseline.retAge.map(toY),    borderColor: '#60a5fa', borderWidth: 2,   pointRadius: 0, tension: 0.3, fill: false },
      { label: 'Optimistic (P95)', data: RAW.scenarios.optimistic.retAge.map(toY),  borderColor: '#4ade80', borderWidth: 1.5, pointRadius: 0, tension: 0.3, fill: false },
    ]
  },
  options: {
    responsive: true, maintainAspectRatio: false,
    interaction: { mode: 'index', intersect: false },
    plugins: {
      legend: { display: true, labels: { boxWidth: 12 } },
      tooltip: { callbacks: { label: ctx => \` \${ctx.dataset.label}: \${ctx.parsed.y.toFixed(1)} years\` } }
    },
    scales: {
      x: { grid: { color: '#1e2535' }, ticks: { maxTicksLimit: 10 } },
      y: { grid: { color: '#1e2535' }, title: { display: true, text: 'Retirement age (years)' }, min: 66 }
    }
  }
});

// ── Chart 6: Contribution Rate [IMP 6] ───────────────────────────────────────
new Chart(document.getElementById('contribChart'), {
  type: 'line',
  data: {
    labels,
    datasets: [
      { label: '35% cap', data: labels.map(() => 0.35), borderColor: 'rgba(248,113,113,0.5)', borderDash: [5,4], borderWidth: 1, pointRadius: 0, fill: false },
      { label: 'Pessimistic (P5)',  data: RAW.scenarios.pessimistic.contrib.map(toY), borderColor: '#f87171', borderWidth: 1.5, pointRadius: 0, tension: 0.1, fill: false },
      { label: 'Baseline (P50)',    data: RAW.scenarios.baseline.contrib.map(toY),    borderColor: '#60a5fa', borderWidth: 2,   pointRadius: 0, tension: 0.1, fill: false },
      { label: 'Optimistic (P95)', data: RAW.scenarios.optimistic.contrib.map(toY),  borderColor: '#4ade80', borderWidth: 1.5, pointRadius: 0, tension: 0.1, fill: false },
    ]
  },
  options: {
    responsive: true, maintainAspectRatio: false,
    interaction: { mode: 'index', intersect: false },
    plugins: {
      legend: { display: true, labels: { boxWidth: 12 } },
      tooltip: { callbacks: { label: ctx => \` \${ctx.dataset.label}: \${(ctx.parsed.y * 100).toFixed(1)}%\` } }
    },
    scales: {
      x: { grid: { color: '#1e2535' }, ticks: { maxTicksLimit: 10 } },
      y: { grid: { color: '#1e2535' }, title: { display: true, text: 'Contribution rate' },
           ticks: { callback: v => (v * 100).toFixed(0) + '%' },
           min: 0.27, max: 0.37 }
    }
  }
});

// ── Improvement cards ─────────────────────────────────────────────────────────
const impGrid = document.getElementById('impGrid');
RAW.improvements.forEach(imp => {
  const badge = { low: 'badge-low', medium: 'badge-medium', high: 'badge-high' }[imp.complexity];
  impGrid.innerHTML += \`
    <div class="imp-card">
      <div class="imp-header">
        <span class="imp-id">#\${imp.id}</span>
        <span class="imp-title">\${imp.title}</span>
        <span class="badge \${badge}">\${imp.complexity}</span>
      </div>
      <p>\${imp.rationale}</p>
    </div>\`;
});

// ── Footer ────────────────────────────────────────────────────────────────────
document.getElementById('footer').textContent =
  'Generated ' + new Date(RAW.generatedAt).toLocaleString() +
  ' · Spain Pension Crash Simulator v2.0.0 · Monte Carlo PAYG Model · 6 Actuarial Improvements';
</script>
</body>
</html>`;
  }
}
