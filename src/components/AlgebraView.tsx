import { RotateCcw } from 'lucide-react';
import { computeKpiSummary, computeSupplierScorecards } from '../utils/scmEngine';
import type { ScmCaseStudy, ScmRecord, ScmWeights, SlicerState } from '../types/scm';

interface AlgebraViewProps {
  activeCase: ScmCaseStudy;
  filteredRecords: ScmRecord[];
  weights: ScmWeights;
  slicer: SlicerState;
  onChangeWeights: (next: ScmWeights) => void;
}

const FORMULA_CARDS = [
  {
    code: '01',
    name: 'OTIF 准时足额交付率',
    formula: 'OTIF = [ Σ (I(T_actual ≤ T_prom + Δ_waive) · I(Q_good ≥ Q_ord)) / (N_total - N_waived) ] × 100%',
    scoringRule: 'S_OTIF = clamp(100 - max(0, Target_OTIF - Actual_OTIF) × 2.0, 0, 100)',
    note: '每低于目标 1 个百分点扣除 2.0 分，严控缺货或延迟齐套。',
  },
  {
    code: '02',
    name: 'DIO 存货周转天数',
    formula: 'DIO = ((Inv_begin + Inv_end) / 2) / (COGS_period / D_period)',
    scoringRule: 'S_DIO = clamp(100 - max(0, Actual_DIO - Target_DIO) × 2.4, 0, 100)',
    note: '按 GMV 加权聚合各节点库存占用天数，超标部分线性扣分。',
  },
  {
    code: '03',
    name: 'OTD 订单交付周期',
    formula: 'OTD = (1 / N) · Σ (T_ePOD - T_released - Δ_consignee_hold)',
    scoringRule: 'S_OTD = clamp(100 - max(0, Actual_OTD - Target_OTD) × 7.5, 0, 100)',
    note: '衡量从推仓下达到终端有效签收的平均履约速度（天）。',
  },
  {
    code: '04',
    name: 'PPM 来料百万件不良率',
    formula: 'PPM = ((D_iqc + D_line_reject) / Q_inspected) × 1,000,000',
    scoringRule: 'S_PPM = clamp(100 - max(0, Actual_PPM - Target_PPM) × 0.085, 0, 100)',
    note: '合并来料抽检判退与产线来料异常报废，按件数加权折算。',
  },
  {
    code: '05',
    name: '履约成本占比',
    formula: 'CostRatio = (C_freight + C_wh + C_expedite + C_claim) / GMV_net × 100%',
    scoringRule: 'S_Cost = clamp(100 - max(0, Actual_CostRatio - Target_CostRatio) × 9.5, 0, 100)',
    note: '防止为了盲目追高 OTIF 而滥用加急空运导致履约边际恶化。',
  },
];

export function AlgebraView({
  activeCase,
  filteredRecords,
  weights,
  slicer,
  onChangeWeights,
}: AlgebraViewProps) {
  const totalWeight = weights.otif + weights.dio + weights.otd + weights.ppm + weights.costRatio || 100;
  const summary = computeKpiSummary(filteredRecords, activeCase.targets, weights, slicer.waiverMode);
  const scorecards = computeSupplierScorecards(filteredRecords, activeCase.targets, weights, slicer.waiverMode);

  const applyPreset = (preset: ScmWeights) => onChangeWeights(preset);

  const updateSingleWeight = (key: keyof ScmWeights, val: number) => {
    onChangeWeights({ ...weights, [key]: val });
  };

  const subScoreItems = [
    { label: 'S_OTIF', val: summary.subScores.otif, actual: `${summary.otif}%`, target: `≥${activeCase.targets.otif}%`, weight: weights.otif },
    { label: 'S_DIO', val: summary.subScores.dio, actual: `${summary.dio}天`, target: `≤${activeCase.targets.dio}天`, weight: weights.dio },
    { label: 'S_OTD', val: summary.subScores.otd, actual: `${summary.otd}天`, target: `≤${activeCase.targets.otd}天`, weight: weights.otd },
    { label: 'S_PPM', val: summary.subScores.ppm, actual: `${summary.ppm}`, target: `≤${activeCase.targets.ppm}`, weight: weights.ppm },
    { label: 'S_Cost', val: summary.subScores.costRatio, actual: `${summary.costRatio}%`, target: `≤${activeCase.targets.costRatio}%`, weight: weights.costRatio },
  ];

  return (
    <div className="space-y-5">
      {/* 头部代数总式与实时代入计算 */}
      <div className="bg-white border border-slate-200/80 rounded-lg p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900">绩效代数与多维加权打分模型</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              综合绩效分 S = ( Σ w_i · S_i ) / ( Σ w_i )，展示各维度实时映射分值与加权代入明细
            </p>
          </div>
          <div className="flex items-center gap-3">
            <span className="text-xs text-slate-500">当前切片加权总分（{summary.recordCount} 笔）</span>
            <span className="text-2xl font-semibold font-mono-num text-[#0F766E]">{summary.compositeScore}</span>
          </div>
        </div>

        {filteredRecords.length === 0 ? (
          <div className="mt-4 p-3.5 bg-amber-50 border border-amber-200 rounded-md text-xs text-[#92400E]">
            当前全局切片条件组合下暂无匹配流水记录（0 笔），请调整上方切片器以恢复计算。
          </div>
        ) : (
          <>
            <div className="mt-4 p-3.5 bg-slate-50 border border-slate-200/80 rounded-md font-mono-num text-xs text-slate-800 overflow-x-auto space-y-1">
              <div className="text-slate-500">
                S_composite = ( {weights.otif}% · S_OTIF + {weights.dio}% · S_DIO + {weights.otd}% · S_OTD + {weights.ppm}% · S_PPM + {weights.costRatio}% · S_Cost ) / {totalWeight}%
              </div>
              <div>
                = ( {weights.otif}% × {summary.subScores.otif} + {weights.dio}% × {summary.subScores.dio} + {weights.otd}% × {summary.subScores.otd} + {weights.ppm}% × {summary.subScores.ppm} + {weights.costRatio}% × {summary.subScores.costRatio} ) / {totalWeight}% = <strong className="text-[#0F766E]">{summary.compositeScore} 分</strong>
              </div>
            </div>

            <div className="mt-3 grid grid-cols-2 sm:grid-cols-5 gap-2.5 text-xs">
              {subScoreItems.map((item) => (
                <div key={item.label} className="p-2.5 bg-slate-50/70 border border-slate-200/70 rounded">
                  <div className="flex items-center justify-between text-slate-500 font-mono-num">
                    <span>{item.label}</span>
                    <span>权重 {item.weight}%</span>
                  </div>
                  <div className="text-base font-semibold font-mono-num text-slate-900 mt-1">{item.val} 分</div>
                  <div className="text-[11px] text-slate-400 font-mono-num mt-0.5">
                    实绩 {item.actual} / 目标 {item.target}
                  </div>
                </div>
              ))}
            </div>
          </>
        )}
      </div>

      {/* 双栏：左侧权重沙盘控制器 + 右侧实时打分结果变动 */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-6 bg-white border border-slate-200/80 rounded-lg p-5">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">权重分配推演沙盘</h3>
              <p className="text-xs text-slate-500 mt-0.5">
                权重合计：<strong className={`font-mono-num ${totalWeight === 100 ? 'text-[#0F766E]' : 'text-[#B45309]'}`}>{totalWeight}%</strong>（系统自动按比例归一化）
              </p>
            </div>
            <button
              type="button"
              onClick={() => applyPreset(activeCase.defaultWeights)}
              className="flex items-center gap-1 px-2.5 py-1 text-xs text-slate-600 border border-slate-200 rounded hover:bg-slate-50 cursor-pointer"
            >
              <RotateCcw className="w-3 h-3" />
              <span>恢复案例默认</span>
            </button>
          </div>

          <div className="flex flex-wrap gap-2 mb-4">
            <button
              type="button"
              onClick={() => applyPreset({ otif: 40, dio: 15, otd: 25, ppm: 10, costRatio: 10 })}
              className="px-2.5 py-1 text-xs bg-slate-50 border border-slate-200 rounded hover:border-[#0F766E] cursor-pointer"
            >
              客户履约优先策略
            </button>
            <button
              type="button"
              onClick={() => applyPreset({ otif: 20, dio: 35, otd: 15, ppm: 10, costRatio: 20 })}
              className="px-2.5 py-1 text-xs bg-slate-50 border border-slate-200 rounded hover:border-[#0F766E] cursor-pointer"
            >
              资金周转降本策略
            </button>
            <button
              type="button"
              onClick={() => applyPreset({ otif: 25, dio: 15, otd: 15, ppm: 35, costRatio: 10 })}
              className="px-2.5 py-1 text-xs bg-slate-50 border border-slate-200 rounded hover:border-[#0F766E] cursor-pointer"
            >
              零缺陷品质优先策略
            </button>
          </div>

          <div className="space-y-4">
            {(
              [
                { key: 'otif', label: 'OTIF 准时足额率权重', val: weights.otif },
                { key: 'dio', label: 'DIO 存货周转权重', val: weights.dio },
                { key: 'otd', label: 'OTD 交付周期权重', val: weights.otd },
                { key: 'ppm', label: 'PPM 来料不良率权重', val: weights.ppm },
                { key: 'costRatio', label: '履约成本占比权重', val: weights.costRatio },
              ] as const
            ).map((item) => (
              <div key={item.key}>
                <div className="flex justify-between text-xs mb-1">
                  <span className="text-slate-700 font-medium">{item.label}</span>
                  <span className="font-mono-num text-[#0F766E] font-semibold">{item.val}%</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={60}
                  step={5}
                  value={item.val}
                  onChange={(e) => updateSingleWeight(item.key, Number(e.target.value))}
                  className="w-full accent-[#0F766E] cursor-pointer"
                />
              </div>
            ))}
          </div>
        </div>

        <div className="lg:col-span-6 bg-white border border-slate-200/80 rounded-lg p-5">
          <h3 className="text-sm font-semibold text-slate-900 mb-1">权重敏感度对供应商分级影响</h3>
          <p className="text-xs text-slate-500 mb-4">调节左侧滑块时，下方供应商综合分与 ABCD 分级实时联动重算</p>

          <div className="divide-y divide-slate-100">
            {scorecards.map((row) => {
              const gradeColor =
                row.grade === 'A'
                  ? 'text-[#15803D]'
                  : row.grade === 'B'
                  ? 'text-[#2563EB]'
                  : row.grade === 'C'
                  ? 'text-[#B45309]'
                  : 'text-[#B91C1C]';
              return (
                <div key={row.supplierId} className="py-2.5 flex items-center justify-between gap-3 text-xs">
                  <div className="min-w-0">
                    <div className="font-medium text-slate-900 truncate">{row.supplierName}</div>
                    <div className="text-slate-400 font-mono-num">
                      OTIF {row.otif}% · DIO {row.dio}天 · PPM {row.ppm}
                    </div>
                  </div>
                  <div className="flex items-center gap-4 shrink-0">
                    <div className="w-24 h-1.5 bg-slate-100 rounded-full overflow-hidden">
                      <div
                        className="h-full bg-[#0F766E] rounded-full transition-all"
                        style={{ width: `${row.compositeScore}%` }}
                      />
                    </div>
                    <span className="font-mono-num font-semibold text-slate-900 w-12 text-right">
                      {row.compositeScore}
                    </span>
                    <span className={`font-semibold w-8 text-right ${gradeColor}`}>{row.grade}级</span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* 5 个形式化公式细则 */}
      <div className="bg-white border border-slate-200/80 rounded-lg p-5">
        <h3 className="text-sm font-semibold text-slate-900 mb-4">指标形式化核算公式与映射函数</h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {FORMULA_CARDS.map((f) => (
            <div key={f.code} className="p-4 border border-slate-200/80 rounded-md bg-slate-50/40">
              <div className="flex items-center gap-2 text-xs font-semibold text-slate-900">
                <span className="font-mono-num text-[#0F766E]">{f.code}.</span>
                <span>{f.name}</span>
              </div>
              <div className="mt-2 p-2.5 bg-white border border-slate-200/70 rounded font-mono-num text-[11px] text-slate-800 overflow-x-auto">
                <div>{f.formula}</div>
                <div className="text-[#0F766E] mt-1">{f.scoringRule}</div>
              </div>
              <p className="text-xs text-slate-500 mt-2">{f.note}</p>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
