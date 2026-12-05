import { useState } from 'react';
import { GitBranch, PlusCircle } from 'lucide-react';
import { computeRootCauseContributors } from '../utils/scmEngine';
import type { KpiKey, ScmCaseStudy, ScmRecord, SlicerState } from '../types/scm';
import { ContributionBarChart } from './Charts';

interface RootCauseViewProps {
  activeCase: ScmCaseStudy;
  filteredRecords: ScmRecord[];
  slicer: SlicerState;
  initialFocusKpi?: KpiKey;
  onCreateCapa: (targetName: string, kpiKey: KpiKey, reason: string, baseline: number, target: number) => void;
}

const KPI_LABELS: Record<KpiKey, { name: string; unit: string }> = {
  otif: { name: 'OTIF 准时足额率', unit: '%' },
  dio: { name: 'DIO 存货周转天数', unit: '天' },
  otd: { name: 'OTD 订单交付周期', unit: '天' },
  ppm: { name: 'PPM 来料不良率', unit: ' PPM' },
  costRatio: { name: '履约成本占比', unit: '%' },
};

export function RootCauseView({
  activeCase,
  filteredRecords,
  slicer,
  initialFocusKpi,
  onCreateCapa,
}: RootCauseViewProps) {
  const [kpiKey, setKpiKey] = useState<KpiKey>(initialFocusKpi || 'otif');
  const [groupBy, setGroupBy] = useState<'supplierName' | 'route' | 'sku'>('supplierName');
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const [createdNotice, setCreatedNotice] = useState<string | null>(null);

  const contributors = computeRootCauseContributors(
    filteredRecords,
    kpiKey,
    activeCase.targets,
    slicer.waiverMode,
    groupBy
  );

  const activeItem =
    contributors.find((c) => c.key === selectedKey) ?? contributors[0] ?? null;

  const relatedRecords = activeItem
    ? filteredRecords.filter((r) => r[groupBy] === activeItem.key)
    : [];

  const unit = KPI_LABELS[kpiKey].unit;

  const handleDispatchCapa = () => {
    if (!activeItem) return;
    onCreateCapa(
      activeItem.label,
      kpiKey,
      `${KPI_LABELS[kpiKey].name}拖累贡献 ${activeItem.gapContributionPct}%（${activeItem.primaryTag}）`,
      activeItem.metricValue,
      activeItem.targetValue
    );
    setCreatedNotice(`已向「${activeItem.label}」派发 CAPA 整改任务并同步至闭环追踪器。`);
  };

  return (
    <div className="space-y-5">
      {/* 头部切片筛选 */}
      <div className="bg-white border border-slate-200/80 rounded-lg p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-base font-semibold text-slate-900">异常归因与逐层根因下钻分析</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            对偏离目标基线的 KPI 自动拆解贡献度靠前的供应商、物流线路与 SKU，定位底层根因标签
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 bg-slate-100 p-0.5 rounded-md">
            {(Object.keys(KPI_LABELS) as KpiKey[]).map((k) => (
              <button
                key={k}
                type="button"
                onClick={() => {
                  setKpiKey(k);
                  setSelectedKey(null);
                }}
                className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  kpiKey === k ? 'bg-white text-[#0F766E] shadow-xs' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {k === 'costRatio' ? '成本占比' : k.toUpperCase()}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1 bg-slate-100 p-0.5 rounded-md">
            {(
              [
                { id: 'supplierName', label: '按供应商' },
                { id: 'route', label: '按物流线路' },
                { id: 'sku', label: '按物料 SKU' },
              ] as const
            ).map((dim) => (
              <button
                key={dim.id}
                type="button"
                onClick={() => {
                  setGroupBy(dim.id);
                  setSelectedKey(null);
                }}
                className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  groupBy === dim.id ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {dim.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* 下钻双栏 */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-6 bg-white border border-slate-200/80 rounded-lg p-5">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-sm font-semibold text-slate-900">
              {KPI_LABELS[kpiKey].name} 拖累贡献度排行
            </h3>
            <span className="text-xs text-slate-500 font-mono-num">
              目标基准：{activeCase.targets[kpiKey]}{unit}
            </span>
          </div>

          <ContributionBarChart
            items={contributors}
            unit={unit}
            selectedKey={activeItem?.key ?? null}
            onSelect={(item) => {
              setSelectedKey(item.key);
              setCreatedNotice(null);
            }}
          />
        </div>

        <div className="lg:col-span-6 bg-white border border-slate-200/80 rounded-lg p-5">
          {activeItem ? (
            <div>
              <div className="flex flex-wrap items-start justify-between gap-3 pb-3 border-b border-slate-100">
                <div>
                  <div className="flex items-center gap-1.5 text-xs text-[#0F766E] font-medium">
                    <GitBranch className="w-3.5 h-3.5" />
                    <span>根因下钻详情</span>
                  </div>
                  <h3 className="text-base font-semibold text-slate-900 mt-1">{activeItem.label}</h3>
                  <p className="text-xs text-slate-500 mt-0.5">{activeItem.subLabel}</p>
                </div>
                <button
                  type="button"
                  onClick={handleDispatchCapa}
                  className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-[#0F766E] hover:bg-[#0D655E] rounded-md cursor-pointer whitespace-nowrap shrink-0"
                >
                  <PlusCircle className="w-3.5 h-3.5" />
                  <span>一键派发 CAPA 整改</span>
                </button>
              </div>

              {createdNotice && (
                <div className="mt-3 px-3 py-2 bg-[#ECFDF5] border border-[#A7F3D0] rounded text-xs text-[#065F46]">
                  {createdNotice}
                </div>
              )}

              <div className="grid grid-cols-3 gap-3 mt-4">
                <div className="p-3 bg-slate-50 border border-slate-200/70 rounded">
                  <div className="text-[11px] text-slate-500">当前实测值</div>
                  <div className="text-lg font-semibold font-mono-num text-slate-900 mt-0.5">
                    {activeItem.metricValue}{unit}
                  </div>
                </div>
                <div className="p-3 bg-slate-50 border border-slate-200/70 rounded">
                  <div className="text-[11px] text-slate-500">目标基线</div>
                  <div className="text-lg font-semibold font-mono-num text-slate-700 mt-0.5">
                    {activeItem.targetValue}{unit}
                  </div>
                </div>
                <div className="p-3 bg-slate-50 border border-slate-200/70 rounded">
                  <div className="text-[11px] text-slate-500">异常拖累贡献</div>
                  <div className="text-lg font-semibold font-mono-num text-[#B45309] mt-0.5">
                    {activeItem.gapContributionPct}%
                  </div>
                </div>
              </div>

              <div className="mt-4 p-3.5 bg-slate-50/70 border border-slate-200/70 rounded text-xs space-y-1.5">
                <div>
                  <span className="text-slate-400">关联根因标签：</span>
                  <span className="font-medium text-slate-900">{activeItem.primaryTag}</span>
                </div>
                <div>
                  <span className="text-slate-400">推荐治理措施：</span>
                  <span className="text-slate-700">{activeItem.suggestedAction}</span>
                </div>
              </div>

              <div className="mt-4">
                <div className="text-xs font-medium text-slate-700 mb-2">
                  底层订单明细追踪（{relatedRecords.length} 笔）
                </div>
                <div className="overflow-x-auto max-h-60 overflow-y-auto border border-slate-200/80 rounded">
                  <table className="w-full text-left text-xs border-collapse">
                    <thead className="bg-slate-50 text-slate-500 sticky top-0">
                      <tr className="border-b border-slate-200">
                        <th className="py-2 px-2.5 font-medium">周期</th>
                        <th className="py-2 px-2.5 font-medium">SKU / 线路</th>
                        <th className="py-2 px-2.5 font-medium text-right">OTD</th>
                        <th className="py-2 px-2.5 font-medium text-right">PPM</th>
                        <th className="py-2 px-2.5 font-medium">根因记录</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {relatedRecords.map((r) => (
                        <tr key={r.id}>
                          <td className="py-2 px-2.5 font-mono-num text-slate-600">{r.period}</td>
                          <td className="py-2 px-2.5">
                            <div className="font-mono-num text-slate-800">{r.sku}</div>
                            <div className="text-[11px] text-slate-400 truncate max-w-[140px]">{r.route}</div>
                          </td>
                          <td className="py-2 px-2.5 text-right font-mono-num">{r.otdDays}天</td>
                          <td className="py-2 px-2.5 text-right font-mono-num">{r.defectPpm}</td>
                          <td className="py-2 px-2.5 text-slate-600">{r.rootCauseTag}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          ) : (
            <div className="py-12 text-center text-xs text-slate-400">请选择左侧贡献项查看根因细节。</div>
          )}
        </div>
      </div>
    </div>
  );
}
