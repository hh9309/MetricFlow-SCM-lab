import type { KpiTargets, ScmRecord, ScmWeights } from '../types/scm';

export type PythonScriptTab = 'core' | 'attribution' | 'sensitivity';

export interface PythonChartBar {
  label: string;
  actual: number;
  target: number;
  unit?: string;
}

export interface PythonRunOutput {
  title: string;
  xAxisLabel: string;
  yAxisLabel: string;
  legendPrimary: string;
  legendSecondary: string;
  bars: PythonChartBar[];
  tableHeaders: string[];
  tableRows: Array<Array<string | number>>;
}

export interface PythonRunPayload {
  waiverMode?: 'net' | 'raw';
  targets: KpiTargets;
  weights: ScmWeights;
  baseline?: { otif: number; dio: number; otd: number; ppm: number; costRatio: number };
  records: ScmRecord[];
}

export interface PythonRunResult {
  stdout: string;
  result: PythonRunOutput;
}

const DEFAULT_PAYLOAD = {
  waiverMode: 'net' as const,
  targets: { otif: 95.0, dio: 34.0, otd: 11.0, ppm: 320, costRatio: 6.8 },
  weights: { otif: 30, dio: 20, otd: 20, ppm: 15, costRatio: 15 },
  baseline: { otif: 72.0, dio: 37.5, otd: 12.2, ppm: 410, costRatio: 7.6 },
};

const round1 = (v: number) => Number(v.toFixed(1));
const round2 = (v: number) => Number(v.toFixed(2));
const clamp = (v: number, lo = 0, hi = 100) => Math.max(lo, Math.min(hi, v));
const sumWeights = (w: ScmWeights) => w.otif + w.dio + w.otd + w.ppm + w.costRatio || 100;

/** 模拟 Python 浮点打印：保留有效小数位，且至少保留一位小数（如 0.0 / 1.8 / 74.22） */
function pyFloat(v: number, digits = 1): string {
  let s = v.toFixed(digits);
  if (s.includes('.')) {
    s = s.replace(/0+$/, '');
    if (s.endsWith('.')) s += '0';
  }
  return s;
}

function runCore(payload: PythonRunPayload): PythonRunResult {
  const records = payload.records ?? [];
  const targets = payload.targets ?? DEFAULT_PAYLOAD.targets;
  const weights = payload.weights ?? DEFAULT_PAYLOAD.weights;
  const waiverMode = payload.waiverMode ?? 'net';

  const emptyResult: PythonRunOutput = {
    title: 'MetricFlow SCM - Normalized KPI Sub-Scores',
    xAxisLabel: 'KPI Dimension',
    yAxisLabel: 'Score (0 - 100)',
    legendPrimary: 'Actual Sub-Score',
    legendSecondary: 'Target Benchmark (100)',
    bars: [],
    tableHeaders: ['KPI', 'Actual Value', 'Sub-Score (0-100)', 'Weight (%)'],
    tableRows: [],
  };

  if (records.length === 0) {
    return {
      stdout: '[MetricFlow KPI Engine] Records=0 | Mode=' + waiverMode + ' | CompositeScore=0',
      result: emptyResult,
    };
  }

  let rawPass = 0;
  let netPass = 0;
  let evalCnt = 0;
  let sumDioW = 0;
  let sumOtd = 0;
  let sumDef = 0;
  let sumQty = 0;
  let totalCost = 0;
  let totalGmv = 0;

  for (const r of records) {
    const ok = Boolean(r.onTimeRaw) && Boolean(r.inFull);
    if (ok) rawPass += 1;

    const waived = r.waiverStatus === 'approved' && waiverMode === 'net';
    if (!waived) {
      evalCnt += 1;
      if (ok) netPass += 1;
    }

    const effOtd = waived ? Math.max(1.0, r.otdDays - Number(r.waiverDays || 0)) : r.otdDays;
    sumOtd += effOtd;
    sumDioW += r.inventoryDaysDio * r.gmvRevenue;
    sumDef += (r.defectPpm / 1_000_000) * r.orderQty;
    sumQty += r.orderQty;
    totalCost += r.fulfillmentCost;
    totalGmv += r.gmvRevenue;
  }

  const otifRaw = (rawPass / records.length) * 100;
  const otif = waiverMode === 'net' && evalCnt > 0 ? (netPass / evalCnt) * 100 : otifRaw;
  const dio = totalGmv > 0 ? sumDioW / totalGmv : 0;
  const otd = sumOtd / records.length;
  const ppm = sumQty > 0 ? (sumDef / sumQty) * 1_000_000 : 0;
  const costRatio = totalGmv > 0 ? (totalCost / totalGmv) * 100 : 0;

  const subScores = {
    OTIF: round1(clamp(100 - Math.max(0, targets.otif - otif) * 2.0)),
    DIO: round1(clamp(100 - Math.max(0, dio - targets.dio) * 2.4)),
    OTD: round1(clamp(100 - Math.max(0, otd - targets.otd) * 7.5)),
    PPM: round1(clamp(100 - Math.max(0, ppm - targets.ppm) * 0.085)),
    CostRatio: round1(clamp(100 - Math.max(0, costRatio - targets.costRatio) * 9.5)),
  };

  const wSum = sumWeights(weights);
  const composite =
    (subScores.OTIF * weights.otif +
      subScores.DIO * weights.dio +
      subScores.OTD * weights.otd +
      subScores.PPM * weights.ppm +
      subScores.CostRatio * weights.costRatio) /
    wSum;

  const actual = {
    OTIF: round1(otif),
    OTIF_RAW: round1(otifRaw),
    DIO: round1(dio),
    OTD: round1(otd),
    PPM: Math.round(ppm),
    CostRatio: round2(costRatio),
  };

  const lines = [
    `[MetricFlow KPI Engine] Records=${records.length} | Mode=${waiverMode} | CompositeScore=${round1(composite).toFixed(1)}`,
    ...Object.keys(subScores).map((k) => {
      const key = k as keyof typeof subScores;
      const val = actual[key as keyof typeof actual];
      const actualText = k === 'PPM' ? String(Math.round(val)) : pyFloat(val, k === 'CostRatio' ? 2 : 1);
      return `  - ${k.padEnd(10)} Actual=${actualText.padEnd(8)} SubScore=${subScores[key].toFixed(1)}/100`;
    }),
  ];

  const result: PythonRunOutput = {
    title: 'MetricFlow SCM - Normalized KPI Sub-Scores',
    xAxisLabel: 'KPI Dimension',
    yAxisLabel: 'Score (0 - 100)',
    legendPrimary: 'Actual Sub-Score',
    legendSecondary: 'Target Benchmark (100)',
    bars: Object.entries(subScores).map(([label, actualVal]) => ({
      label,
      actual: actualVal,
      target: 100,
      unit: ' pts',
    })),
    tableHeaders: ['KPI', 'Actual Value', 'Sub-Score (0-100)', 'Weight (%)'],
    tableRows: [
      ['OTIF', `${pyFloat(actual.OTIF, 1)}%`, subScores.OTIF, weights.otif],
      ['DIO', `${pyFloat(actual.DIO, 1)} d`, subScores.DIO, weights.dio],
      ['OTD', `${pyFloat(actual.OTD, 1)} d`, subScores.OTD, weights.otd],
      ['PPM', `${actual.PPM}`, subScores.PPM, weights.ppm],
      ['CostRatio', `${pyFloat(actual.CostRatio, 2)}%`, subScores.CostRatio, weights.costRatio],
    ],
  };

  return { stdout: lines.join('\n'), result };
}

function runAttribution(payload: PythonRunPayload): PythonRunResult {
  const records = payload.records ?? [];
  const targetOtif = payload.targets?.otif ?? DEFAULT_PAYLOAD.targets.otif;

  const groups = new Map<string, ScmRecord[]>();
  for (const r of records) {
    const list = groups.get(r.supplierName) ?? [];
    list.push(r);
    groups.set(r.supplierName, list);
  }

  const rows = Array.from(groups.entries()).map(([supplier, items]) => {
    const evalItems = items.filter((x) => x.waiverStatus !== 'approved');
    const passCount = evalItems.filter((x) => x.onTimeRaw && x.inFull).length;
    const actual = evalItems.length > 0 ? (passCount / evalItems.length) * 100 : 100;
    const drag = Math.max(0, targetOtif - actual) * items.length;
    return { supplier, count: items.length, actual_otif: round1(actual), drag, contribution_pct: 0 };
  });

  const totalDrag = rows.reduce((acc, r) => acc + r.drag, 0);
  for (const r of rows) {
    r.contribution_pct = totalDrag > 0 ? round1((r.drag / totalDrag) * 100) : 0;
  }
  rows.sort((a, b) => b.drag - a.drag);

  const stdout = [
    `[OTIF Attribution] Target=${String(targetOtif)}% | Suppliers=${rows.length}`,
    ...rows.map(
      (r, idx) =>
        `  ${idx + 1}. ${r.supplier} | OTIF=${pyFloat(r.actual_otif, 1)}% | DragShare=${pyFloat(r.contribution_pct, 1)}%`
    ),
  ].join('\n');

  const result: PythonRunOutput = {
    title: 'OTIF Gap Drag Contribution by Supplier',
    xAxisLabel: 'Supplier',
    yAxisLabel: 'Drag Share (%)',
    legendPrimary: 'Drag Share (%)',
    legendSecondary: 'Zero Drag Reference',
    bars: rows.map((r) => ({
      label: r.supplier.slice(0, 10),
      actual: r.contribution_pct,
      target: 0,
      unit: '%',
    })),
    tableHeaders: ['Supplier', 'Orders', 'Actual OTIF', 'Drag Share (%)'],
    tableRows: rows.map((r) => [
      r.supplier,
      r.count,
      `${pyFloat(r.actual_otif, 1)}%`,
      `${pyFloat(r.contribution_pct, 1)}%`,
    ]),
  };

  return { stdout, result };
}

function scoreMetrics(
  m: { otif: number; dio: number; otd: number; ppm: number; costRatio: number },
  t: { otif: number; dio: number; otd: number; ppm: number; costRatio: number },
  w: ScmWeights
): number {
  const sOtif = clamp(100.0 - Math.max(0, t.otif - m.otif) * 2.0);
  const sDio = clamp(100.0 - Math.max(0, m.dio - t.dio) * 2.4);
  const sOtd = clamp(100.0 - Math.max(0, m.otd - t.otd) * 7.5);
  const sPpm = clamp(100.0 - Math.max(0, m.ppm - t.ppm) * 0.085);
  const sCost = clamp(100.0 - Math.max(0, m.costRatio - t.costRatio) * 9.5);
  const wSum = sumWeights(w);
  return round2(
    (sOtif * w.otif + sDio * w.dio + sOtd * w.otd + sPpm * w.ppm + sCost * w.costRatio) / wSum
  );
}

function runSensitivity(payload: PythonRunPayload): PythonRunResult {
  const targets = payload.targets ?? DEFAULT_PAYLOAD.targets;
  const weights = payload.weights ?? DEFAULT_PAYLOAD.weights;
  const base = payload.baseline ?? DEFAULT_PAYLOAD.baseline;

  const baseScore = scoreMetrics(base, targets, weights);
  const scenarios: Array<[string, typeof base]> = [
    ['OTIF +3.0%', { ...base, otif: Math.min(100.0, base.otif + 3.0) }],
    ['DIO -3.0d', { ...base, dio: Math.max(1.0, base.dio - 3.0) }],
    ['OTD -1.5d', { ...base, otd: Math.max(0.5, base.otd - 1.5) }],
    ['PPM -100', { ...base, ppm: Math.max(0, base.ppm - 100) }],
    ['Cost -0.6%', { ...base, costRatio: Math.max(0.5, base.costRatio - 0.6) }],
  ];

  const rows = scenarios
    .map(([action, patched]) => {
      const newScore = scoreMetrics(patched, targets, weights);
      return { action, base_score: baseScore, new_score: newScore, lift: round2(newScore - baseScore) };
    })
    .sort((a, b) => b.lift - a.lift);

  const stdout = [
    `[Sensitivity Audit] BaseScore=${pyFloat(rows[0]?.base_score ?? baseScore, 2)}`,
    ...rows.map(
      (r) =>
        `  - ${r.action.padEnd(12)} -> NewScore=${pyFloat(r.new_score, 2)} (+${pyFloat(r.lift, 2)} pts)`
    ),
  ].join('\n');

  const result: PythonRunOutput = {
    title: 'Marginal Composite Score Lift Sensitivity',
    xAxisLabel: 'Improvement Action',
    yAxisLabel: 'Score Lift (+pts)',
    legendPrimary: 'Score Lift (+pts)',
    legendSecondary: 'Zero Baseline',
    bars: rows.map((r) => ({ label: r.action, actual: r.lift, target: 0, unit: ' pts' })),
    tableHeaders: ['Improvement Lever', 'Base Score', 'Projected Score', 'Marginal Lift'],
    tableRows: rows.map((r) => [r.action, r.base_score, r.new_score, `+${pyFloat(r.lift, 2)}`]),
  };

  return { stdout, result };
}

/**
 * 静态部署环境（如 GitHub Pages）没有 Node/Python 执行服务时，
 * 用浏览器内置内核等效执行三份默认脚本的核算逻辑。
 */
export function runPythonLocally(tab: PythonScriptTab, payload: PythonRunPayload): PythonRunResult {
  if (tab === 'attribution') return runAttribution(payload);
  if (tab === 'sensitivity') return runSensitivity(payload);
  return runCore(payload);
}
