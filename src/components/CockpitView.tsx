import { useState } from 'react';
import { ArrowRight, ArrowUpRight, ArrowDownRight, ShieldAlert } from 'lucide-react';
import {
  computeHeatmapMatrix,
  computeKpiSummary,
  computeSupplierScorecards,
  formatCurrencyCNY,
} from '../utils/scmEngine';
import type {
  CapaItem,
  KpiKey,
  ModuleId,
  ScmCaseStudy,
  ScmRecord,
  ScmWeights,
  SlicerState,
} from '../types/scm';
import { DualTrendChart, HeatmapMatrix, Sparkline } from './Charts';
import { KpiStabilitySection } from './KpiStabilitySection';

interface CockpitViewProps {
  activeCase: ScmCaseStudy;
  filteredRecords: ScmRecord[];
  weights: ScmWeights;
  slicer: SlicerState;
  capas: CapaItem[];
  onChangeSlicer: (next: SlicerState) => void;
  onNavigateModule: (mod: ModuleId, focusKpi?: KpiKey) => void;
  onQuickCreateCapa: (targetName: string, kpiKey: KpiKey, reason: string, baseline: number, target: number) => void;
}

export function CockpitView({
  activeCase,
  filteredRecords,
  weights,
  slicer,
  capas,
  onChangeSlicer,
  onNavigateModule,
  onQuickCreateCapa,
}: CockpitViewProps) {
  const [trendKpi, setTrendKpi] = useState<KpiKey>('otif');
  const [heatmapMetric, setHeatmapMetric] = useState<KpiKey | 'compositeScore'>('compositeScore');

  const summary = computeKpiSummary(filteredRecords, activeCase.targets, weights, slicer.waiverMode);
  const heatmap = computeHeatmapMatrix(filteredRecords, activeCase.targets, weights, slicer.waiverMode);
  const supplierRows = computeSupplierScorecards(filteredRecords, activeCase.targets, weights, slicer.waiverMode);

  const kpiCards: Array<{
    key: KpiKey;
    title: string;
    valueText: string;
    targetText: string;
    deltaText: string;
    isPositiveGood: boolean;
    deltaVal: number;
    passed: boolean;
    nearWarn: boolean;
    spark: number[];
    achievementPct: number;
  }> = [
    {
      key: 'otif',
      title: 'OTIF 准时足额率',
      valueText: `${summary.otif}%`,
      targetText: `目标 ≥${activeCase.targets.otif}%`,
      deltaVal: summary.momDelta.otif,
      deltaText: `${summary.momDelta.otif >= 0 ? '+' : ''}${summary.momDelta.otif}% 环比`,
      isPositiveGood: true,
      passed: summary.otif >= activeCase.targets.otif,
      nearWarn: summary.otif >= activeCase.targets.otif - 3 && summary.otif < activeCase.targets.otif,
      spark: activeCase.monthlyTrend.map((m) => (slicer.waiverMode === 'net' ? m.otifNet : m.otifRaw)),
      achievementPct: Math.min(100, Math.round((summary.otif / activeCase.targets.otif) * 100)),
    },
    {
      key: 'dio',
      title: 'DIO 存货周转天数',
      valueText: `${summary.dio} 天`,
      targetText: `目标 ≤${activeCase.targets.dio} 天`,
      deltaVal: summary.momDelta.dio,
      deltaText: `${summary.momDelta.dio >= 0 ? '+' : ''}${summary.momDelta.dio} 天 环比`,
      isPositiveGood: false,
      passed: summary.dio <= activeCase.targets.dio,
      nearWarn: summary.dio > activeCase.targets.dio && summary.dio <= activeCase.targets.dio * 1.12,
      spark: activeCase.monthlyTrend.map((m) => m.dio),
      achievementPct: Math.min(100, Math.round((activeCase.targets.dio / Math.max(1, summary.dio)) * 100)),
    },
    {
      key: 'otd',
      title: 'OTD 订单交付周期',
      valueText: `${summary.otd} 天`,
      targetText: `目标 ≤${activeCase.targets.otd} 天`,
      deltaVal: summary.momDelta.otd,
      deltaText: `${summary.momDelta.otd >= 0 ? '+' : ''}${summary.momDelta.otd} 天 环比`,
      isPositiveGood: false,
      passed: summary.otd <= activeCase.targets.otd,
      nearWarn: summary.otd > activeCase.targets.otd && summary.otd <= activeCase.targets.otd * 1.15,
      spark: activeCase.monthlyTrend.map((m) => m.otd),
      achievementPct: Math.min(100, Math.round((activeCase.targets.otd / Math.max(0.5, summary.otd)) * 100)),
    },
    {
      key: 'ppm',
      title: 'PPM 来料不良率',
      valueText: `${summary.ppm}`,
      targetText: `目标 ≤${activeCase.targets.ppm} PPM`,
      deltaVal: summary.momDelta.ppm,
      deltaText: `${summary.momDelta.ppm >= 0 ? '+' : ''}${summary.momDelta.ppm} 环比`,
      isPositiveGood: false,
      passed: summary.ppm <= activeCase.targets.ppm,
      nearWarn: summary.ppm > activeCase.targets.ppm && summary.ppm <= activeCase.targets.ppm * 1.25,
      spark: activeCase.monthlyTrend.map((m) => m.ppm),
      achievementPct: Math.min(100, Math.round((activeCase.targets.ppm / Math.max(1, summary.ppm)) * 100)),
    },
    {
      key: 'costRatio',
      title: '履约成本占比',
      valueText: `${summary.costRatio}%`,
      targetText: `目标 ≤${activeCase.targets.costRatio}%`,
      deltaVal: summary.momDelta.costRatio,
      deltaText: `${summary.momDelta.costRatio >= 0 ? '+' : ''}${summary.momDelta.costRatio}% 环比`,
      isPositiveGood: false,
      passed: summary.costRatio <= activeCase.targets.costRatio,
      nearWarn: summary.costRatio > activeCase.targets.costRatio && summary.costRatio <= activeCase.targets.costRatio * 1.12,
      spark: activeCase.monthlyTrend.map((m) => m.costRatio),
      achievementPct: Math.min(100, Math.round((activeCase.targets.costRatio / Math.max(0.5, summary.costRatio)) * 100)),
    },
  ];

  const handleHeatmapClick = (category: string, region: string) => {
    const toggleOff = slicer.category === category && slicer.region === region;
    onChangeSlicer({
      ...slicer,
      category: toggleOff ? '全部品类' : category,
      region: toggleOff ? '全部区域' : region,
    });
  };

  const healthTier =
    summary.compositeScore >= 88
      ? { label: '健康可控', color: 'text-[#15803D]' }
      : summary.compositeScore >= 76
      ? { label: '中度预警', color: 'text-[#B45309]' }
      : { label: '严重失衡', color: 'text-[#B91C1C]' };

  const openCapas = capas.filter((c) => c.caseId === activeCase.id && c.status !== 'closed');

  return (
    <div className="space-y-5">
      {/* 场景导语条 */}
      <div className="bg-white border border-slate-200/80 rounded-lg px-5 py-3.5 flex flex-wrap items-center justify-between gap-4">
        <div className="min-w-0">
          <div className="flex items-center gap-2 text-xs text-slate-500">
            <span className="font-mono-num text-[#0F766E] font-medium">{activeCase.code}</span>
            <span>·</span>
            <span>{activeCase.industry}</span>
            <span>·</span>
            <span>样本 {summary.recordCount} 笔订单流水</span>
            <span>·</span>
            <span>豁免核准 {summary.waivedCount} 笔</span>
          </div>
          <h2 className="text-base font-semibold text-slate-900 mt-0.5 truncate">{activeCase.title}</h2>
        </div>
        <div className="flex items-center gap-6 shrink-0">
          <div className="text-right">
            <div className="text-xs text-slate-500">加权健康度总分</div>
            <div className="flex items-baseline gap-2 justify-end">
              <span className="text-2xl font-semibold font-mono-num text-slate-900">{summary.compositeScore}</span>
              <span className={`text-xs font-medium ${healthTier.color}`}>{healthTier.label}</span>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onNavigateModule('ai')}
            className="px-3.5 py-2 text-xs font-medium text-white bg-[#0F766E] hover:bg-[#0D655E] rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            AI 异常问诊
          </button>
        </div>
      </div>

      {/* 5 大核心 KPI 卡片行 */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3.5">
        {kpiCards.map((card) => {
          const statusLabel = card.passed ? '达标' : card.nearWarn ? '预警' : '异常';
          const statusColor = card.passed
            ? 'text-[#15803D]'
            : card.nearWarn
            ? 'text-[#B45309]'
            : 'text-[#B91C1C]';
          const deltaGood = card.isPositiveGood ? card.deltaVal >= 0 : card.deltaVal <= 0;
          return (
            <button
              key={card.key}
              type="button"
              onClick={() => onNavigateModule('rootcause', card.key)}
              className="text-left bg-white border border-slate-200/80 hover:border-[#0F766E]/40 rounded-lg p-4 transition-colors cursor-pointer group"
            >
              <div className="flex items-center justify-between gap-2 text-xs text-slate-500">
                <span className="truncate">{card.title}</span>
                <span className={`font-medium shrink-0 ${statusColor}`}>{statusLabel}</span>
              </div>

              <div className="mt-2.5 flex items-end justify-between gap-2">
                <span className="text-2xl font-semibold text-slate-900 font-mono-num tracking-tight">
                  {card.valueText}
                </span>
                <Sparkline
                  values={card.spark}
                  color={card.passed ? '#0F766E' : card.nearWarn ? '#D97706' : '#DC2626'}
                />
              </div>

              <div className="mt-3 pt-2.5 border-t border-slate-100 flex items-center justify-between text-[11px] font-mono-num">
                <span className="text-slate-500">{card.targetText}</span>
                <span className={`flex items-center gap-0.5 ${deltaGood ? 'text-[#15803D]' : 'text-[#B91C1C]'}`}>
                  {card.deltaVal >= 0 ? (
                    <ArrowUpRight className="w-3 h-3" />
                  ) : (
                    <ArrowDownRight className="w-3 h-3" />
                  )}
                  {card.deltaText}
                </span>
              </div>

              <div className="mt-2 flex items-center gap-2">
                <div className="flex-1 h-1.5 bg-slate-100 rounded-full overflow-hidden">
                  <div
                    className={`h-full rounded-full ${
                      card.passed ? 'bg-[#0F766E]' : card.nearWarn ? 'bg-[#D97706]' : 'bg-[#DC2626]'
                    }`}
                    style={{ width: `${card.achievementPct}%` }}
                  />
                </div>
                <span className="text-[11px] text-slate-500 font-mono-num">达成 {card.achievementPct}%</span>
              </div>
            </button>
          );
        })}
      </div>

      {/* 中部双栏可视化：6个月双口径趋势图 + 权重结构与待办 CAPA */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-8 bg-white border border-slate-200/80 rounded-lg p-5">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">6 个月绩效波动与双口径轨迹</h3>
              <p className="text-xs text-slate-500 mt-0.5">
                {trendKpi === 'otif' && slicer.waiverMode === 'net'
                  ? '实线为豁免不可抗力后净 OTIF，虚线为原始毛 OTIF'
                  : '展示周期趋势与目标基准线偏离度'}
              </p>
            </div>
            <div className="flex items-center gap-1 bg-slate-100 p-0.5 rounded-md">
              {(
                [
                  { id: 'otif', label: 'OTIF' },
                  { id: 'dio', label: 'DIO' },
                  { id: 'otd', label: 'OTD' },
                  { id: 'ppm', label: 'PPM' },
                  { id: 'costRatio', label: '成本占比' },
                ] as const
              ).map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setTrendKpi(t.id)}
                  className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    trendKpi === t.id ? 'bg-white text-[#0F766E] shadow-xs' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>
          </div>

          <DualTrendChart
            trend={activeCase.monthlyTrend}
            kpiKey={trendKpi}
            targetValue={activeCase.targets[trendKpi]}
            waiverMode={slicer.waiverMode}
          />
        </div>

        <div className="lg:col-span-4 bg-white border border-slate-200/80 rounded-lg p-5 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-900">绩效构成与在途整改</h3>
              <button
                type="button"
                onClick={() => onNavigateModule('algebra')}
                className="text-xs text-[#0F766E] hover:underline cursor-pointer"
              >
                调整权重
              </button>
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              总履约额 {formatCurrencyCNY(summary.totalGmv)} · 履约费 {formatCurrencyCNY(summary.totalCost)}
            </p>

            {/* 权重配比条 */}
            <div className="mt-4 space-y-2.5">
              {[
                { label: 'OTIF 准时足额', w: weights.otif, color: 'bg-[#0F766E]' },
                { label: 'DIO 存货周转', w: weights.dio, color: 'bg-[#2563EB]' },
                { label: 'OTD 交付周期', w: weights.otd, color: 'bg-[#0284C7]' },
                { label: 'PPM 来料质量', w: weights.ppm, color: 'bg-[#D97706]' },
                { label: '履约成本占比', w: weights.costRatio, color: 'bg-slate-600' },
              ].map((item) => (
                <div key={item.label} className="text-xs">
                  <div className="flex justify-between text-slate-600 mb-1">
                    <span>{item.label}</span>
                    <span className="font-mono-num">{item.w}%</span>
                  </div>
                  <div className="h-1.5 bg-slate-100 rounded-full overflow-hidden">
                    <div className={`h-full ${item.color} rounded-full`} style={{ width: `${item.w}%` }} />
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="mt-5 pt-4 border-t border-slate-100">
            <div className="flex items-center justify-between text-xs mb-2">
              <span className="font-medium text-slate-800">进行中 CAPA 闭环任务（{openCapas.length}）</span>
              <button
                type="button"
                onClick={() => onNavigateModule('capa')}
                className="text-[#0F766E] hover:underline flex items-center gap-0.5 cursor-pointer"
              >
                <span>进入追踪</span>
                <ArrowRight className="w-3 h-3" />
              </button>
            </div>
            {openCapas.length === 0 ? (
              <div className="text-xs text-slate-500 py-2">当前案例所有整改任务已闭环验证。</div>
            ) : (
              <div className="space-y-2">
                {openCapas.slice(0, 2).map((c) => (
                  <div key={c.id} className="p-2.5 bg-slate-50 border border-slate-200/60 rounded text-xs">
                    <div className="flex items-center justify-between font-medium text-slate-800">
                      <span>{c.targetName}</span>
                      <span className="text-[#B45309] font-mono-num">截止 {c.dueDate}</span>
                    </div>
                    <div className="text-slate-500 mt-0.5 truncate">{c.triggerReason}</div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* 近 6 个月焦点 KPI 历史走势与稳定性分析（Recharts） */}
      <KpiStabilitySection
        trend={activeCase.monthlyTrend}
        focusKpi={trendKpi}
        onChangeFocusKpi={setTrendKpi}
        targets={activeCase.targets}
        waiverMode={slicer.waiverMode}
      />

      {/* 底部交叉热力矩阵 + 异常供应商快速下钻 */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-7 bg-white border border-slate-200/80 rounded-lg p-5">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">品类 × 区域交叉绩效热力矩阵</h3>
              <p className="text-xs text-slate-500 mt-0.5">点击任意单元格即可联动全局切片器下钻过滤</p>
            </div>
            <select
              value={heatmapMetric}
              onChange={(e) => setHeatmapMetric(e.target.value as KpiKey | 'compositeScore')}
              className="bg-slate-50 border border-slate-200 rounded-md px-2.5 py-1 text-xs text-slate-700 cursor-pointer"
            >
              <option value="compositeScore">综合健康分</option>
              <option value="otif">OTIF 交付率</option>
              <option value="dio">DIO 周转天数</option>
              <option value="otd">OTD 周期</option>
              <option value="ppm">PPM 不良率</option>
              <option value="costRatio">履约成本占比</option>
            </select>
          </div>

          <HeatmapMatrix
            categories={heatmap.categories}
            regions={heatmap.regions}
            cells={heatmap.cells}
            selectedMetric={heatmapMetric}
            targets={activeCase.targets}
            activeCategory={slicer.category}
            activeRegion={slicer.region}
            onSelectCell={handleHeatmapClick}
          />
        </div>

        <div className="lg:col-span-5 bg-white border border-slate-200/80 rounded-lg p-5">
          <div className="flex items-center justify-between mb-3">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">风险主体警示榜（按综合分升序）</h3>
              <p className="text-xs text-slate-500 mt-0.5">自动识别连续不达标主体，一键派发 CAPA</p>
            </div>
            <button
              type="button"
              onClick={() => onNavigateModule('scorecard')}
              className="text-xs text-[#0F766E] hover:underline cursor-pointer"
            >
              全部计分卡
            </button>
          </div>

          <div className="divide-y divide-slate-100">
            {supplierRows.slice(0, 4).map((row) => {
              const isRisk = row.compositeScore < 82;
              const alreadyOpen = capas.some(
                (c) => c.caseId === activeCase.id && c.targetName === row.supplierName && c.status !== 'closed'
              );
              return (
                <div key={row.supplierId} className="py-2.5 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 text-xs font-medium text-slate-900">
                      <span className="truncate">{row.supplierName}</span>
                      <span className="text-slate-400 font-normal">· {row.grade}级</span>
                      {row.consecutiveMisses >= 2 && (
                        <span className="text-[#B91C1C] font-normal flex items-center gap-0.5">
                          <ShieldAlert className="w-3 h-3" />
                          连续{row.consecutiveMisses}期未达标
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] text-slate-500 mt-0.5 truncate">
                      OTIF {row.otif}% · PPM {row.ppm} · {row.primaryIssue}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span
                      className={`text-sm font-semibold font-mono-num ${
                        isRisk ? 'text-[#B91C1C]' : 'text-[#0F766E]'
                      }`}
                    >
                      {row.compositeScore}
                    </span>
                    {isRisk && (
                      <button
                        type="button"
                        disabled={alreadyOpen}
                        onClick={() =>
                          onQuickCreateCapa(
                            row.supplierName,
                            row.ppm > activeCase.targets.ppm ? 'ppm' : 'otif',
                            row.primaryIssue,
                            row.ppm > activeCase.targets.ppm ? row.ppm : row.otif,
                            row.ppm > activeCase.targets.ppm ? activeCase.targets.ppm : activeCase.targets.otif
                          )
                        }
                        className={`px-2 py-1 text-[11px] font-medium rounded border whitespace-nowrap cursor-pointer ${
                          alreadyOpen
                            ? 'bg-slate-50 text-slate-400 border-slate-200 cursor-default'
                            : 'bg-white text-[#0F766E] border-[#0F766E]/40 hover:bg-[#0F766E]/5'
                        }`}
                      >
                        {alreadyOpen ? '已在整改' : '派发CAPA'}
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
