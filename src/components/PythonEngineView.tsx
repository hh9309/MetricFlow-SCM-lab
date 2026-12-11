import { useEffect, useState } from 'react';
import { Check, Copy, Download, Info, Loader2, Play, RotateCcw, Terminal } from 'lucide-react';
import { computeCompositeScore, computeKpiSummary } from '../utils/scmEngine';
import { runPythonLocally } from '../utils/pythonRunner';
import type { PythonRunOutput, PythonScriptTab } from '../utils/pythonRunner';
import type { ScmCaseStudy, ScmRecord, ScmWeights, SlicerState } from '../types/scm';

interface PythonEngineViewProps {
  activeCase: ScmCaseStudy;
  filteredRecords: ScmRecord[];
  weights: ScmWeights;
  slicer: SlicerState;
}

type ScriptTab = PythonScriptTab;

const PYTHON_MODULES: Record<
  ScriptTab,
  { filename: string; title: string; desc: string; code: string }
> = {
  core: {
    filename: 'metricflow_kpi_engine.py',
    title: '核心指标统一口径核算引擎',
    desc: '支持项目内直接运行（接入当前切片流水）与复制导出至外部 Python 3 环境独立运行，含英文图表输出脚本。',
    code: `import json
import os

# Standalone sample dataset for running outside MetricFlow SCM
DEFAULT_PAYLOAD = {
    "waiverMode": "net",
    "targets": {"otif": 95.0, "dio": 34.0, "otd": 11.0, "ppm": 320, "costRatio": 6.8},
    "weights": {"otif": 30, "dio": 20, "otd": 20, "ppm": 15, "costRatio": 15},
    "records": [
        {"supplierName": "Supplier-A", "orderQty": 2400, "onTimeRaw": False, "inFull": False, "otdDays": 14.5, "defectPpm": 520, "inventoryDaysDio": 41.2, "fulfillmentCost": 118000, "gmvRevenue": 1420000, "waiverStatus": "none", "waiverDays": 0},
        {"supplierName": "Supplier-B", "orderQty": 1400, "onTimeRaw": True, "inFull": True, "otdDays": 9.2, "defectPpm": 150, "inventoryDaysDio": 28.4, "fulfillmentCost": 88000, "gmvRevenue": 1560000, "waiverStatus": "none", "waiverDays": 0},
        {"supplierName": "Supplier-C", "orderQty": 1800, "onTimeRaw": False, "inFull": True, "otdDays": 15.2, "defectPpm": 340, "inventoryDaysDio": 38.6, "fulfillmentCost": 112000, "gmvRevenue": 1610000, "waiverStatus": "approved", "waiverDays": 4.0},
    ],
}

def clamp(val: float, lo: float = 0.0, hi: float = 100.0) -> float:
    return max(lo, min(hi, val))

def calculate_scm_kpis(records: list, targets: dict, weights: dict, waiver_mode: str = "net") -> dict:
    if not records:
        return {}

    raw_pass, net_pass, eval_cnt = 0, 0, 0
    sum_dio_w, sum_otd, sum_def, sum_qty, total_cost, total_gmv = 0.0, 0.0, 0.0, 0.0, 0.0, 0.0

    for r in records:
        ok = bool(r.get("onTimeRaw")) and bool(r.get("inFull"))
        if ok:
            raw_pass += 1
        waived = (r.get("waiverStatus") == "approved") and (waiver_mode == "net")
        if not waived:
            eval_cnt += 1
            if ok:
                net_pass += 1
        eff_otd = max(1.0, r["otdDays"] - float(r.get("waiverDays") or 0)) if waived else r["otdDays"]
        sum_otd += eff_otd
        sum_dio_w += r["inventoryDaysDio"] * r["gmvRevenue"]
        sum_def += (r["defectPpm"] / 1_000_000.0) * r["orderQty"]
        sum_qty += r["orderQty"]
        total_cost += r["fulfillmentCost"]
        total_gmv += r["gmvRevenue"]

    otif_raw = (raw_pass / len(records)) * 100.0
    otif = (net_pass / eval_cnt) * 100.0 if (waiver_mode == "net" and eval_cnt > 0) else otif_raw
    dio = sum_dio_w / total_gmv if total_gmv > 0 else 0.0
    otd = sum_otd / len(records)
    ppm = (sum_def / sum_qty) * 1_000_000.0 if sum_qty > 0 else 0.0
    cost_ratio = (total_cost / total_gmv) * 100.0 if total_gmv > 0 else 0.0

    sub = {
        "OTIF": round(clamp(100.0 - max(0.0, targets["otif"] - otif) * 2.0), 1),
        "DIO": round(clamp(100.0 - max(0.0, dio - targets["dio"]) * 2.4), 1),
        "OTD": round(clamp(100.0 - max(0.0, otd - targets["otd"]) * 7.5), 1),
        "PPM": round(clamp(100.0 - max(0.0, ppm - targets["ppm"]) * 0.085), 1),
        "CostRatio": round(clamp(100.0 - max(0.0, cost_ratio - targets["costRatio"]) * 9.5), 1),
    }
    w_sum = sum(weights.values()) or 100
    composite = (
        sub["OTIF"] * weights["otif"] + sub["DIO"] * weights["dio"] +
        sub["OTD"] * weights["otd"] + sub["PPM"] * weights["ppm"] + sub["CostRatio"] * weights["costRatio"]
    ) / w_sum

    return {
        "actual": {"OTIF": round(otif, 1), "OTIF_RAW": round(otif_raw, 1), "DIO": round(dio, 1), "OTD": round(otd, 1), "PPM": round(ppm), "CostRatio": round(cost_ratio, 2)},
        "sub_scores": sub,
        "composite_score": round(composite, 1),
    }

def render_english_chart(res: dict):
    try:
        import matplotlib.pyplot as plt
        labels = list(res["sub_scores"].keys())
        scores = list(res["sub_scores"].values())
        baseline = [100.0] * len(labels)
        x = range(len(labels))
        fig, ax = plt.subplots(figsize=(7.5, 3.8))
        ax.bar([i - 0.18 for i in x], scores, width=0.35, color="#0F766E", label="Actual Sub-Score")
        ax.bar([i + 0.18 for i in x], baseline, width=0.35, color="#CBD5E1", label="Target Baseline (100)")
        ax.set_title("MetricFlow SCM - KPI Sub-Scores vs Target Baseline")
        ax.set_xlabel("KPI Dimension")
        ax.set_ylabel("Normalized Score (0 - 100)")
        ax.set_xticks(list(x))
        ax.set_xticklabels(labels)
        ax.set_ylim(0, 115)
        ax.legend(loc="upper right")
        plt.tight_layout()
        plt.show()
    except ImportError:
        pass

if __name__ == "__main__":
    data_file = os.environ.get("METRICFLOW_DATA_FILE")
    payload = json.load(open(data_file, "r", encoding="utf-8")) if data_file else DEFAULT_PAYLOAD
    res = calculate_scm_kpis(payload["records"], payload["targets"], payload["weights"], payload.get("waiverMode", "net"))

    print(f"[MetricFlow KPI Engine] Records={len(payload['records'])} | Mode={payload.get('waiverMode', 'net')} | CompositeScore={res['composite_score']}")
    for k, v in res["sub_scores"].items():
        print(f"  - {k:<10} Actual={res['actual'][k]:<8} SubScore={v}/100")

    out_file = os.environ.get("METRICFLOW_OUT_FILE")
    if out_file:
        chart_payload = {
            "title": "MetricFlow SCM - Normalized KPI Sub-Scores",
            "xAxisLabel": "KPI Dimension",
            "yAxisLabel": "Score (0 - 100)",
            "legendPrimary": "Actual Sub-Score",
            "legendSecondary": "Target Benchmark (100)",
            "bars": [{"label": k, "actual": v, "target": 100, "unit": " pts"} for k, v in res["sub_scores"].items()],
            "tableHeaders": ["KPI", "Actual Value", "Sub-Score (0-100)", "Weight (%)"],
            "tableRows": [
                ["OTIF", f"{res['actual']['OTIF']}%", res["sub_scores"]["OTIF"], payload["weights"]["otif"]],
                ["DIO", f"{res['actual']['DIO']} d", res["sub_scores"]["DIO"], payload["weights"]["dio"]],
                ["OTD", f"{res['actual']['OTD']} d", res["sub_scores"]["OTD"], payload["weights"]["otd"]],
                ["PPM", f"{res['actual']['PPM']}", res["sub_scores"]["PPM"], payload["weights"]["ppm"]],
                ["CostRatio", f"{res['actual']['CostRatio']}%", res["sub_scores"]["CostRatio"], payload["weights"]["costRatio"]],
            ],
        }
        with open(out_file, "w", encoding="utf-8") as f:
            json.dump(chart_payload, f, ensure_ascii=False)
    else:
        render_english_chart(res)
`,
  },
  attribution: {
    filename: 'attribution_waterfall.py',
    title: '异常贡献度拆解与帕累托归因脚本',
    desc: '按供应商维度拆解 OTIF 拖累贡献度（%），识别头部关键整改对象，支持内外独立运行。',
    code: `import json
import os
from collections import defaultdict

DEFAULT_PAYLOAD = {
    "targets": {"otif": 95.0},
    "records": [
        {"supplierName": "Supplier-A", "onTimeRaw": False, "inFull": False, "waiverStatus": "none", "rootCauseTag": "Capacity shortage"},
        {"supplierName": "Supplier-B", "onTimeRaw": True, "inFull": True, "waiverStatus": "none", "rootCauseTag": "On schedule"},
        {"supplierName": "Supplier-D", "onTimeRaw": False, "inFull": False, "waiverStatus": "none", "rootCauseTag": "Packaging defect"},
    ],
}

def decompose_otif_drag(records: list, target_otif: float) -> list:
    groups = defaultdict(list)
    for r in records:
        groups[r["supplierName"]].append(r)

    rows = []
    for sup, items in groups.items():
        eval_items = [x for x in items if x.get("waiverStatus") != "approved"]
        actual = (sum(1 for x in eval_items if x["onTimeRaw"] and x["inFull"]) / len(eval_items)) * 100.0 if eval_items else 100.0
        drag = max(0.0, target_otif - actual) * len(items)
        rows.append({"supplier": sup, "count": len(items), "actual_otif": round(actual, 1), "drag": drag})

    total_drag = sum(r["drag"] for r in rows)
    for r in rows:
        r["contribution_pct"] = round((r["drag"] / total_drag) * 100.0, 1) if total_drag > 0 else 0.0
    return sorted(rows, key=lambda x: x["drag"], reverse=True)

def render_english_chart(rows: list, target_otif: float):
    try:
        import matplotlib.pyplot as plt
        labels = [r["supplier"] for r in rows]
        vals = [r["contribution_pct"] for r in rows]
        fig, ax = plt.subplots(figsize=(7.5, 3.8))
        ax.bar(labels, vals, color="#D97706", label="Drag Contribution (%)")
        ax.set_title(f"OTIF Gap Drag Attribution (Target >= {target_otif}%)")
        ax.set_xlabel("Supplier Entity")
        ax.set_ylabel("Drag Share (%)")
        ax.legend(loc="upper right")
        plt.tight_layout()
        plt.show()
    except ImportError:
        pass

if __name__ == "__main__":
    data_file = os.environ.get("METRICFLOW_DATA_FILE")
    payload = json.load(open(data_file, "r", encoding="utf-8")) if data_file else DEFAULT_PAYLOAD
    target_otif = payload["targets"]["otif"]
    ranked = decompose_otif_drag(payload["records"], target_otif)

    print(f"[OTIF Attribution] Target={target_otif}% | Suppliers={len(ranked)}")
    for idx, r in enumerate(ranked, 1):
        print(f"  {idx}. {r['supplier']} | OTIF={r['actual_otif']}% | DragShare={r['contribution_pct']}%")

    out_file = os.environ.get("METRICFLOW_OUT_FILE")
    if out_file:
        chart_payload = {
            "title": "OTIF Gap Drag Contribution by Supplier",
            "xAxisLabel": "Supplier",
            "yAxisLabel": "Drag Share (%)",
            "legendPrimary": "Drag Share (%)",
            "legendSecondary": "Zero Drag Reference",
            "bars": [{"label": r["supplier"][:10], "actual": r["contribution_pct"], "target": 0, "unit": "%"} for r in ranked],
            "tableHeaders": ["Supplier", "Orders", "Actual OTIF", "Drag Share (%)"],
            "tableRows": [[r["supplier"], r["count"], f"{r['actual_otif']}%", f"{r['contribution_pct']}%"] for r in ranked],
        }
        with open(out_file, "w", encoding="utf-8") as f:
            json.dump(chart_payload, f, ensure_ascii=False)
    else:
        render_english_chart(ranked, target_otif)
`,
  },
  sensitivity: {
    filename: 'sensitivity_audit.py',
    title: '权重敏感度与边际收益校验脚本',
    desc: '定量测算五大 KPI 单位改善对综合绩效分的边际拉升幅度，辅助制定最优 CAPA 优先级。',
    code: `import json
import os

DEFAULT_PAYLOAD = {
    "targets": {"otif": 95.0, "dio": 34.0, "otd": 11.0, "ppm": 320, "costRatio": 6.8},
    "weights": {"otif": 30, "dio": 20, "otd": 20, "ppm": 15, "costRatio": 15},
    "baseline": {"otif": 72.0, "dio": 37.5, "otd": 12.2, "ppm": 410, "costRatio": 7.6},
}

def clamp(v: float) -> float:
    return max(0.0, min(100.0, v))

def score_metrics(m: dict, t: dict, w: dict) -> float:
    s_otif = clamp(100.0 - max(0.0, t["otif"] - m["otif"]) * 2.0)
    s_dio = clamp(100.0 - max(0.0, m["dio"] - t["dio"]) * 2.4)
    s_otd = clamp(100.0 - max(0.0, m["otd"] - t["otd"]) * 7.5)
    s_ppm = clamp(100.0 - max(0.0, m["ppm"] - t["ppm"]) * 0.085)
    s_cost = clamp(100.0 - max(0.0, m["costRatio"] - t["costRatio"]) * 9.5)
    w_sum = sum(w.values()) or 100
    return round((s_otif * w["otif"] + s_dio * w["dio"] + s_otd * w["otd"] + s_ppm * w["ppm"] + s_cost * w["costRatio"]) / w_sum, 2)

def compute_sensitivity(base: dict, t: dict, w: dict) -> list:
    base_score = score_metrics(base, t, w)
    scenarios = [
        ("OTIF +3.0%", {**base, "otif": min(100.0, base["otif"] + 3.0)}),
        ("DIO -3.0d", {**base, "dio": max(1.0, base["dio"] - 3.0)}),
        ("OTD -1.5d", {**base, "otd": max(0.5, base["otd"] - 1.5)}),
        ("PPM -100", {**base, "ppm": max(0.0, base["ppm"] - 100)}),
        ("Cost -0.6%", {**base, "costRatio": max(0.5, base["costRatio"] - 0.6)}),
    ]
    out = []
    for name, patched in scenarios:
        new_score = score_metrics(patched, t, w)
        out.append({"action": name, "base_score": base_score, "new_score": new_score, "lift": round(new_score - base_score, 2)})
    return sorted(out, key=lambda x: x["lift"], reverse=True)

def render_english_chart(rows: list):
    try:
        import matplotlib.pyplot as plt
        labels = [r["action"] for r in rows]
        lifts = [r["lift"] for r in rows]
        fig, ax = plt.subplots(figsize=(7.5, 3.8))
        ax.bar(labels, lifts, color="#0F766E", label="Composite Score Lift (+pts)")
        ax.set_title("Marginal Score Sensitivity Analysis")
        ax.set_xlabel("Improvement Lever")
        ax.set_ylabel("Score Lift (pts)")
        ax.legend(loc="upper right")
        plt.tight_layout()
        plt.show()
    except ImportError:
        pass

if __name__ == "__main__":
    data_file = os.environ.get("METRICFLOW_DATA_FILE")
    payload = json.load(open(data_file, "r", encoding="utf-8")) if data_file else DEFAULT_PAYLOAD
    base = payload.get("baseline") or DEFAULT_PAYLOAD["baseline"]
    rows = compute_sensitivity(base, payload["targets"], payload["weights"])

    print(f"[Sensitivity Audit] BaseScore={rows[0]['base_score']}")
    for r in rows:
        print(f"  - {r['action']:<12} -> NewScore={r['new_score']} (+{r['lift']} pts)")

    out_file = os.environ.get("METRICFLOW_OUT_FILE")
    if out_file:
        chart_payload = {
            "title": "Marginal Composite Score Lift Sensitivity",
            "xAxisLabel": "Improvement Action",
            "yAxisLabel": "Score Lift (+pts)",
            "legendPrimary": "Score Lift (+pts)",
            "legendSecondary": "Zero Baseline",
            "bars": [{"label": r["action"], "actual": r["lift"], "target": 0, "unit": " pts"} for r in rows],
            "tableHeaders": ["Improvement Lever", "Base Score", "Projected Score", "Marginal Lift"],
            "tableRows": [[r["action"], r["base_score"], r["new_score"], f"+{r['lift']}"] for r in rows],
        }
        with open(out_file, "w", encoding="utf-8") as f:
            json.dump(chart_payload, f, ensure_ascii=False)
    else:
        render_english_chart(rows)
`,
  },
};

function PythonOutputChart({ data }: { data: PythonRunOutput }) {
  const width = 560;
  const height = 220;
  const padL = 46;
  const padR = 18;
  const padT = 28;
  const padB = 42;
  const chartW = width - padL - padR;
  const chartH = height - padT - padB;

  const maxVal = Math.max(
    10,
    ...data.bars.map((b) => Math.max(b.actual, b.target || 0))
  );
  const yTop = Math.ceil(maxVal * 1.15);
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((t) => t * yTop);
  const slotW = chartW / Math.max(1, data.bars.length);
  const hasSecondary = data.bars.some((b) => b.target > 0);

  return (
    <div className="bg-slate-50/60 border border-slate-200/80 rounded-md p-3">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-2 px-1">
        <span className="text-xs font-semibold text-slate-800">{data.title}</span>
        <div className="flex items-center gap-4 text-[11px] text-slate-600">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-xs bg-[#0F766E] inline-block" />
            {data.legendPrimary}
          </span>
          {hasSecondary && (
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-xs bg-slate-300 inline-block" />
              {data.legendSecondary}
            </span>
          )}
        </div>
      </div>

      <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-auto overflow-visible">
        {ticks.map((tk, i) => {
          const y = padT + chartH - (tk / yTop) * chartH;
          return (
            <g key={i}>
              <line x1={padL} y1={y} x2={width - padR} y2={y} stroke="#E2E8F0" strokeDasharray="3 3" />
              <text x={padL - 6} y={y + 3.5} textAnchor="end" className="fill-slate-400 text-[10px] font-mono-num">
                {tk.toFixed(tk < 10 ? 1 : 0)}
              </text>
            </g>
          );
        })}

        {/* Y axis label */}
        <text
          x={12}
          y={padT + chartH / 2}
          textAnchor="middle"
          transform={`rotate(-90 12 ${padT + chartH / 2})`}
          className="fill-slate-500 text-[10px]"
        >
          {data.yAxisLabel}
        </text>

        {/* Axes */}
        <line x1={padL} y1={padT + chartH} x2={width - padR} y2={padT + chartH} stroke="#94A3B8" strokeWidth={1} />
        <line x1={padL} y1={padT} x2={padL} y2={padT + chartH} stroke="#94A3B8" strokeWidth={1} />

        {data.bars.map((b, idx) => {
          const cx = padL + idx * slotW + slotW / 2;
          const barW = hasSecondary ? Math.min(24, slotW * 0.3) : Math.min(34, slotW * 0.48);
          const hActual = (b.actual / yTop) * chartH;
          const yActual = padT + chartH - hActual;

          const hTarget = (b.target / yTop) * chartH;
          const yTarget = padT + chartH - hTarget;

          return (
            <g key={b.label}>
              {hasSecondary && (
                <rect
                  x={cx + 2}
                  y={yTarget}
                  width={barW}
                  height={Math.max(0, hTarget)}
                  rx={2}
                  fill="#CBD5E1"
                />
              )}
              <rect
                x={hasSecondary ? cx - barW - 2 : cx - barW / 2}
                y={yActual}
                width={barW}
                height={Math.max(0, hActual)}
                rx={2}
                fill="#0F766E"
              />
              <text
                x={hasSecondary ? cx - barW / 2 - 2 : cx}
                y={yActual - 4}
                textAnchor="middle"
                className="fill-slate-700 text-[10px] font-mono-num font-medium"
              >
                {b.actual}
              </text>
              <text
                x={cx}
                y={padT + chartH + 14}
                textAnchor="middle"
                className="fill-slate-600 text-[10px] font-mono-num"
              >
                {b.label}
              </text>
            </g>
          );
        })}

        {/* X axis label */}
        <text x={padL + chartW / 2} y={height - 4} textAnchor="middle" className="fill-slate-500 text-[10px]">
          {data.xAxisLabel}
        </text>
      </svg>
    </div>
  );
}

export function PythonEngineView({
  activeCase,
  filteredRecords,
  weights,
  slicer,
}: PythonEngineViewProps) {
  const [activeTab, setActiveTab] = useState<ScriptTab>('core');
  const [codeDrafts, setCodeDrafts] = useState<Record<ScriptTab, string>>({
    core: PYTHON_MODULES.core.code,
    attribution: PYTHON_MODULES.attribution.code,
    sensitivity: PYTHON_MODULES.sensitivity.code,
  });
  const [copied, setCopied] = useState(false);

  const [running, setRunning] = useState(false);
  const [runError, setRunError] = useState<string | null>(null);
  const [runNotice, setRunNotice] = useState<string | null>(null);
  const [runMode, setRunMode] = useState<'server' | 'browser' | null>(null);
  const [stdout, setStdout] = useState<string>('');
  const [outputData, setOutputData] = useState<PythonRunOutput | null>(null);

  // 实时敏感度模拟参数
  const [simOtifGain, setSimOtifGain] = useState(2.5);
  const [simDioDrop, setSimDioDrop] = useState(3.0);
  const [simPpmDrop, setSimPpmDrop] = useState(100);
  const [simCostDrop, setSimCostDrop] = useState(0.5);

  const baseSummary = computeKpiSummary(filteredRecords, activeCase.targets, weights, slicer.waiverMode);
  const simMetrics = {
    otif: Math.min(100, Number((baseSummary.otif + simOtifGain).toFixed(1))),
    dio: Math.max(5, Number((baseSummary.dio - simDioDrop).toFixed(1))),
    otd: baseSummary.otd,
    ppm: Math.max(0, baseSummary.ppm - simPpmDrop),
    costRatio: Math.max(1, Number((baseSummary.costRatio - simCostDrop).toFixed(2))),
  };
  const simScore = computeCompositeScore(simMetrics, activeCase.targets, weights);
  const scoreLift = Number((simScore - baseSummary.compositeScore).toFixed(1));

  const currentMeta = PYTHON_MODULES[activeTab];
  const currentCode = codeDrafts[activeTab];

  const handleRunCode = async () => {
    setRunning(true);
    setRunError(null);
    setRunNotice(null);

    const runInBrowser = () => {
      const local = runPythonLocally(activeTab, {
        waiverMode: slicer.waiverMode,
        targets: activeCase.targets,
        weights,
        baseline: {
          otif: baseSummary.otif,
          dio: baseSummary.dio,
          otd: baseSummary.otd,
          ppm: baseSummary.ppm,
          costRatio: baseSummary.costRatio,
        },
        records: filteredRecords,
      });
      setStdout(local.stdout);
      setOutputData(local.result);
      setRunMode('browser');
      setRunNotice(
        '当前环境未检测到 Python 执行服务（静态部署），已自动切换为浏览器内置核算内核，按默认脚本口径完成核算。' +
          (currentCode !== PYTHON_MODULES[activeTab].code
            ? ' 您已修改脚本内容，自定义 Python 代码需在本地 npm run dev 环境执行，此处仍按默认脚本逻辑核算。'
            : '')
      );
    };

    try {
      const res = await fetch('/api/python/run', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          code: currentCode,
          payload: {
            waiverMode: slicer.waiverMode,
            targets: activeCase.targets,
            weights,
            baseline: {
              otif: baseSummary.otif,
              dio: baseSummary.dio,
              otd: baseSummary.otd,
              ppm: baseSummary.ppm,
              costRatio: baseSummary.costRatio,
            },
            records: filteredRecords,
          },
        }),
      });

      // 静态托管（如 GitHub Pages）会返回 HTML 页面，直接 res.json() 会抛 Unexpected token '<'
      const contentType = res.headers.get('content-type') ?? '';
      if (!contentType.includes('application/json')) {
        runInBrowser();
        return;
      }

      const data = await res.json();
      if (!res.ok) {
        setRunMode(null);
        setRunError(data.error || '运行 Python 脚本失败');
        return;
      }
      setStdout(data.stdout || '执行完成，无标准输出。');
      setOutputData((data.result as PythonRunOutput) || null);
      setRunMode('server');
    } catch {
      // 网络不可达或响应非 JSON 时回退到浏览器内置核算内核
      runInBrowser();
    } finally {
      setRunning(false);
    }
  };

  useEffect(() => {
    setStdout('');
    setOutputData(null);
    setRunError(null);
    setRunNotice(null);
    setRunMode(null);
  }, [activeTab, activeCase.id]);

  const handleCopy = () => {
    navigator.clipboard.writeText(currentCode);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const handleDownloadPy = () => {
    const blob = new Blob([currentCode], { type: 'text/x-python;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = currentMeta.filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-5">
      <div className="bg-white border border-slate-200/80 rounded-lg p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-base font-semibold text-slate-900">Python 绩效核算与归因引擎</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            纯 Python 3 独立可执行脚本（零三方强依赖），支持点击「运行代码」实时接入当前切片数据并输出英文图表与统计表，也可复制至外部 Python 环境独立运行
          </p>
        </div>

        <div className="flex items-center gap-1 bg-slate-100 p-0.5 rounded-md">
          {(
            [
              { id: 'core', label: '01. 核心指标核算' },
              { id: 'attribution', label: '02. 异常归因拆解' },
              { id: 'sensitivity', label: '03. 敏感度校验' },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setActiveTab(t.id)}
              className={`px-3 py-1.5 text-xs font-medium rounded transition-colors cursor-pointer whitespace-nowrap ${
                activeTab === t.id ? 'bg-white text-[#0F766E] shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* 代码编辑器 + 运行控制 + 输出窗口 */}
        <div className="lg:col-span-8 space-y-4">
          <div className="bg-white border border-slate-200/80 rounded-lg p-5">
            <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
              <div>
                <div className="text-xs font-mono-num text-[#0F766E]">{currentMeta.filename}</div>
                <h3 className="text-sm font-semibold text-slate-900 mt-0.5">{currentMeta.title}</h3>
                <p className="text-xs text-slate-500 mt-0.5">{currentMeta.desc}</p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={running}
                  onClick={handleRunCode}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-white bg-[#0F766E] hover:bg-[#0D655E] disabled:opacity-60 rounded cursor-pointer whitespace-nowrap"
                >
                  {running ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Play className="w-3.5 h-3.5" />}
                  <span>{running ? '运行中...' : '运行代码'}</span>
                </button>
                <button
                  type="button"
                  onClick={handleCopy}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs text-slate-700 border border-slate-200 rounded hover:bg-slate-50 cursor-pointer whitespace-nowrap"
                >
                  {copied ? <Check className="w-3.5 h-3.5 text-[#15803D]" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copied ? '已复制' : '复制代码'}</span>
                </button>
                <button
                  type="button"
                  onClick={handleDownloadPy}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs text-slate-700 border border-slate-200 rounded hover:bg-slate-50 cursor-pointer whitespace-nowrap"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>下载 .py</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setCodeDrafts((prev) => ({ ...prev, [activeTab]: PYTHON_MODULES[activeTab].code }))
                  }
                  className="inline-flex items-center gap-1 px-2 py-1.5 text-xs text-slate-500 hover:text-slate-900 cursor-pointer"
                  title="重置默认脚本"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            <textarea
              value={currentCode}
              onChange={(e) => setCodeDrafts((prev) => ({ ...prev, [activeTab]: e.target.value }))}
              spellCheck={false}
              rows={15}
              className="w-full p-4 bg-[#0F172A] text-slate-100 rounded-md text-xs font-mono-num leading-relaxed focus:outline-none focus:ring-1 focus:ring-[#0F766E] resize-y"
            />
          </div>

          {/* 输出窗口 */}
          <div className="bg-white border border-slate-200/80 rounded-lg p-5">
            <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                <Terminal className="w-4 h-4 text-[#0F766E]" />
                <span>代码运行输出窗口（Output Console）</span>
              </div>
              <span
                className={`text-xs font-mono-num ${
                  runMode === 'browser' ? 'text-amber-600' : 'text-slate-400'
                }`}
              >
                {runMode === 'browser' ? '浏览器内置内核' : 'Python 3.11'} · 样本 {filteredRecords.length} 笔
              </span>
            </div>

            {runNotice && (
              <div className="mt-3 p-3 bg-amber-50 border border-amber-200 rounded text-xs text-amber-800 flex items-start gap-2">
                <Info className="w-3.5 h-3.5 mt-0.5 shrink-0" />
                <span className="leading-relaxed">{runNotice}</span>
              </div>
            )}

            {runError && (
              <div className="mt-3 p-3 bg-rose-50 border border-rose-200 rounded text-xs font-mono-num text-[#991B1B] whitespace-pre-wrap">
                {runError}
              </div>
            )}

            {!stdout && !outputData && !runError ? (
              <div className="py-10 text-center text-xs text-slate-400">
                点击右上角「运行代码」，将在容器内调用 Python 3 实时执行上方脚本并渲染输出图表、统计表与终端日志；静态部署环境自动切换为浏览器内置核算内核。
              </div>
            ) : (
              <div className="mt-4 space-y-4">
                {outputData && (
                  <>
                    <PythonOutputChart data={outputData} />

                    <div className="overflow-x-auto border border-slate-200/80 rounded-md">
                      <table className="w-full text-left text-xs border-collapse">
                        <thead className="bg-slate-50 text-slate-600">
                          <tr className="border-b border-slate-200">
                            {outputData.tableHeaders.map((h) => (
                              <th key={h} className="py-2 px-3 font-medium">
                                {h}
                              </th>
                            ))}
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 font-mono-num">
                          {outputData.tableRows.map((row, rIdx) => (
                            <tr key={rIdx} className="hover:bg-slate-50/70">
                              {row.map((cell, cIdx) => (
                                <td key={cIdx} className="py-2 px-3 text-slate-800">
                                  {cell}
                                </td>
                              ))}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </>
                )}

                {stdout && (
                  <div>
                    <div className="text-[11px] font-medium text-slate-500 mb-1.5">终端标准输出（stdout）</div>
                    <pre className="p-3 bg-slate-900 text-emerald-300 rounded-md text-xs font-mono-num overflow-x-auto whitespace-pre-wrap">
                      {stdout}
                    </pre>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        {/* 交互式敏感度试算台 */}
        <div className="lg:col-span-4 bg-white border border-slate-200/80 rounded-lg p-5 h-fit">
          <div>
            <div className="flex items-center gap-1.5 text-xs font-medium text-[#0F766E]">
              <Play className="w-3.5 h-3.5" />
              <span>实时参数敏感度试算台</span>
            </div>
            <h3 className="text-sm font-semibold text-slate-900 mt-1">改善收益边际模拟</h3>
            <p className="text-xs text-slate-500 mt-0.5">
              基于当前切片基线（{baseSummary.compositeScore} 分），验证各 KPI 改善对综合评分的拉动效率
            </p>

            <div className="mt-4 space-y-3.5 text-xs">
              <div>
                <div className="flex justify-between mb-1">
                  <span className="text-slate-700">OTIF 提升幅度</span>
                  <span className="font-mono-num text-[#0F766E]">+{simOtifGain}%</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={8}
                  step={0.5}
                  value={simOtifGain}
                  onChange={(e) => setSimOtifGain(Number(e.target.value))}
                  className="w-full accent-[#0F766E] cursor-pointer"
                />
              </div>

              <div>
                <div className="flex justify-between mb-1">
                  <span className="text-slate-700">DIO 压降天数</span>
                  <span className="font-mono-num text-[#0F766E]">-{simDioDrop} 天</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={10}
                  step={0.5}
                  value={simDioDrop}
                  onChange={(e) => setSimDioDrop(Number(e.target.value))}
                  className="w-full accent-[#0F766E] cursor-pointer"
                />
              </div>

              <div>
                <div className="flex justify-between mb-1">
                  <span className="text-slate-700">PPM 压降幅度</span>
                  <span className="font-mono-num text-[#0F766E]">-{simPpmDrop} PPM</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={300}
                  step={20}
                  value={simPpmDrop}
                  onChange={(e) => setSimPpmDrop(Number(e.target.value))}
                  className="w-full accent-[#0F766E] cursor-pointer"
                />
              </div>

              <div>
                <div className="flex justify-between mb-1">
                  <span className="text-slate-700">履约成本占比降幅</span>
                  <span className="font-mono-num text-[#0F766E]">-{simCostDrop}%</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={2}
                  step={0.1}
                  value={simCostDrop}
                  onChange={(e) => setSimCostDrop(Number(e.target.value))}
                  className="w-full accent-[#0F766E] cursor-pointer"
                />
              </div>
            </div>
          </div>

          <div className="mt-5 pt-4 border-t border-slate-100">
            <div className="flex items-center justify-between text-xs text-slate-500">
              <span>模拟后综合绩效分</span>
              <span className="font-mono-num text-[#15803D] font-medium">
                {scoreLift >= 0 ? `+${scoreLift}` : scoreLift} 分
              </span>
            </div>
            <div className="mt-1 flex items-baseline justify-between">
              <span className="text-2xl font-semibold font-mono-num text-slate-900">{simScore} 分</span>
              <span className="text-xs font-mono-num text-slate-500">
                OTIF {simMetrics.otif}% · DIO {simMetrics.dio}天
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
