import { useState } from 'react';
import { PlusCircle, Search } from 'lucide-react';
import { computeSupplierScorecards, formatCurrencyCNY } from '../utils/scmEngine';
import type { KpiKey, ScmCaseStudy, ScmRecord, ScmWeights, SlicerState, SupplierScoreRow } from '../types/scm';
import { SupplierScatterPlot } from './Charts';

interface ScorecardViewProps {
  activeCase: ScmCaseStudy;
  filteredRecords: ScmRecord[];
  weights: ScmWeights;
  slicer: SlicerState;
  onCreateCapa: (targetName: string, kpiKey: KpiKey, reason: string, baseline: number, target: number) => void;
}

export function ScorecardView({
  activeCase,
  filteredRecords,
  weights,
  slicer,
  onCreateCapa,
}: ScorecardViewProps) {
  const [gradeFilter, setGradeFilter] = useState<'ALL' | 'A' | 'B' | 'C' | 'D'>('ALL');
  const [searchText, setSearchText] = useState('');
  const [selectedRow, setSelectedRow] = useState<SupplierScoreRow | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const allRows = computeSupplierScorecards(filteredRecords, activeCase.targets, weights, slicer.waiverMode);

  const filteredRows = allRows.filter((r) => {
    if (gradeFilter !== 'ALL' && r.grade !== gradeFilter) return false;
    if (searchText.trim() && !r.supplierName.includes(searchText.trim()) && !r.category.includes(searchText.trim())) {
      return false;
    }
    return true;
  });

  const activeDetail = selectedRow ?? filteredRows[0] ?? null;

  const gradeCounts = {
    A: allRows.filter((r) => r.grade === 'A').length,
    B: allRows.filter((r) => r.grade === 'B').length,
    C: allRows.filter((r) => r.grade === 'C').length,
    D: allRows.filter((r) => r.grade === 'D').length,
  };

  const gradeTextClass = (g: SupplierScoreRow['grade']) => {
    if (g === 'A') return 'text-[#15803D]';
    if (g === 'B') return 'text-[#2563EB]';
    if (g === 'C') return 'text-[#B45309]';
    return 'text-[#B91C1C]';
  };

  const handleDispatch = (row: SupplierScoreRow) => {
    const worstKpi: KpiKey =
      row.ppm > activeCase.targets.ppm
        ? 'ppm'
        : row.otif < activeCase.targets.otif
        ? 'otif'
        : row.dio > activeCase.targets.dio
        ? 'dio'
        : 'costRatio';
    onCreateCapa(
      row.supplierName,
      worstKpi,
      `计分卡评级 ${row.grade} 级（${row.compositeScore} 分）：${row.primaryIssue}`,
      row[worstKpi],
      activeCase.targets[worstKpi]
    );
    setNotice(`已为「${row.supplierName}」生成 CAPA 整改单并关联份额观察规则。`);
  };

  return (
    <div className="space-y-5">
      {/* 头部说明与分级分布切片 */}
      <div className="bg-white border border-slate-200/80 rounded-lg p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-base font-semibold text-slate-900">供应商与履约团队绩效计分卡</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            依据当前权重模型自动核算 ABCD 分级，联动配额调整建议与财务奖惩对账明细
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-1 bg-slate-100 p-0.5 rounded-md">
            {(
              [
                { id: 'ALL', label: `全部 (${allRows.length})` },
                { id: 'A', label: `A级 (${gradeCounts.A})` },
                { id: 'B', label: `B级 (${gradeCounts.B})` },
                { id: 'C', label: `C级 (${gradeCounts.C})` },
                { id: 'D', label: `D级 (${gradeCounts.D})` },
              ] as const
            ).map((g) => (
              <button
                key={g.id}
                type="button"
                onClick={() => setGradeFilter(g.id)}
                className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  gradeFilter === g.id ? 'bg-white text-[#0F766E] shadow-xs' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {g.label}
              </button>
            ))}
          </div>

          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchText}
              onChange={(e) => setSearchText(e.target.value)}
              placeholder="搜索供应商或品类"
              className="pl-8 pr-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-md focus:outline-none focus:border-[#0F766E] w-44"
            />
          </div>
        </div>
      </div>

      {/* 四象限散点图 + 选中主体配额与奖惩明细 */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-6 bg-white border border-slate-200/80 rounded-lg p-5">
          <h3 className="text-sm font-semibold text-slate-900 mb-1">绩效得分 × 采购体量四象限矩阵</h3>
          <p className="text-xs text-slate-500 mb-3">点击气泡可联动右侧查看份额分配与奖惩明细</p>
          <SupplierScatterPlot
            rows={filteredRows}
            selectedId={activeDetail?.supplierId ?? null}
            onSelect={(r) => {
              setSelectedRow(r);
              setNotice(null);
            }}
          />
        </div>

        <div className="lg:col-span-6 bg-white border border-slate-200/80 rounded-lg p-5">
          {activeDetail ? (
            <div>
              <div className="flex items-start justify-between gap-3 pb-3 border-b border-slate-100">
                <div>
                  <div className="text-xs text-slate-500 font-mono-num">
                    {activeDetail.supplierId} · {activeDetail.category} · {activeDetail.region}
                  </div>
                  <h3 className="text-base font-semibold text-slate-900 mt-1">{activeDetail.supplierName}</h3>
                </div>
                <div className="text-right">
                  <span className={`text-xl font-semibold font-mono-num ${gradeTextClass(activeDetail.grade)}`}>
                    {activeDetail.compositeScore} 分 · {activeDetail.grade}级
                  </span>
                </div>
              </div>

              {notice && (
                <div className="mt-3 px-3 py-2 bg-[#ECFDF5] border border-[#A7F3D0] rounded text-xs text-[#065F46]">
                  {notice}
                </div>
              )}

              <div className="grid grid-cols-2 gap-3 mt-4 text-xs">
                <div className="p-3 bg-slate-50 border border-slate-200/70 rounded">
                  <div className="text-slate-400">下周期配额分配建议</div>
                  <div className="text-sm font-semibold text-slate-900 mt-1">{activeDetail.quotaAdvice}</div>
                </div>
                <div className="p-3 bg-slate-50 border border-slate-200/70 rounded">
                  <div className="text-slate-400">激励 / 扣款对账金额</div>
                  <div
                    className={`text-sm font-semibold font-mono-num mt-1 ${
                      activeDetail.financialAdjustment >= 0 ? 'text-[#15803D]' : 'text-[#B91C1C]'
                    }`}
                  >
                    {activeDetail.financialAdjustment >= 0 ? '返利激励 +' : 'SLA 扣款 '}
                    {formatCurrencyCNY(activeDetail.financialAdjustment)}
                  </div>
                </div>
              </div>

              <div className="mt-4 text-xs space-y-2 text-slate-600">
                <div className="flex justify-between py-1.5 border-b border-slate-100">
                  <span>履约结算总额（GMV）</span>
                  <span className="font-mono-num text-slate-900">{formatCurrencyCNY(activeDetail.totalGmv)}</span>
                </div>
                <div className="flex justify-between py-1.5 border-b border-slate-100">
                  <span>连续不达标周期计数</span>
                  <span className="font-mono-num text-slate-900">{activeDetail.consecutiveMisses} 期</span>
                </div>
                <div className="flex justify-between py-1.5">
                  <span>首要风险标签</span>
                  <span className="text-slate-900">{activeDetail.primaryIssue}</span>
                </div>
              </div>

              {activeDetail.compositeScore < 85 && (
                <div className="mt-4 pt-3 border-t border-slate-100 flex justify-end">
                  <button
                    type="button"
                    onClick={() => handleDispatch(activeDetail)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-[#0F766E] hover:bg-[#0D655E] rounded-md cursor-pointer"
                  >
                    <PlusCircle className="w-3.5 h-3.5" />
                    <span>派发 CAPA 整改单</span>
                  </button>
                </div>
              )}
            </div>
          ) : (
            <div className="py-12 text-center text-xs text-slate-400">暂无匹配供应商记录。</div>
          )}
        </div>
      </div>

      {/* 高密度计分卡明细表 */}
      <div className="bg-white border border-slate-200/80 rounded-lg p-5">
        <h3 className="text-sm font-semibold text-slate-900 mb-3">月度绩效计分卡与财务对账总表</h3>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-200 text-slate-500">
                <th className="py-2.5 px-3 font-medium">主体名称</th>
                <th className="py-2.5 px-3 font-medium">品类 / 区域</th>
                <th className="py-2.5 px-3 font-medium text-right">OTIF</th>
                <th className="py-2.5 px-3 font-medium text-right">DIO</th>
                <th className="py-2.5 px-3 font-medium text-right">OTD</th>
                <th className="py-2.5 px-3 font-medium text-right">PPM</th>
                <th className="py-2.5 px-3 font-medium text-right">成本占比</th>
                <th className="py-2.5 px-3 font-medium text-right">综合得分</th>
                <th className="py-2.5 px-3 font-medium text-center">分级</th>
                <th className="py-2.5 px-3 font-medium">配额策略</th>
                <th className="py-2.5 px-3 font-medium text-right">奖惩对账</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredRows.map((row) => (
                <tr
                  key={row.supplierId}
                  onClick={() => {
                    setSelectedRow(row);
                    setNotice(null);
                  }}
                  className={`cursor-pointer transition-colors ${
                    activeDetail?.supplierId === row.supplierId ? 'bg-[#0F766E]/5' : 'hover:bg-slate-50/70'
                  }`}
                >
                  <td className="py-2.5 px-3 font-medium text-slate-900 whitespace-nowrap">{row.supplierName}</td>
                  <td className="py-2.5 px-3 text-slate-500 whitespace-nowrap">
                    {row.category} · {row.region}
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono-num">{row.otif}%</td>
                  <td className="py-2.5 px-3 text-right font-mono-num">{row.dio}天</td>
                  <td className="py-2.5 px-3 text-right font-mono-num">{row.otd}天</td>
                  <td className="py-2.5 px-3 text-right font-mono-num">{row.ppm}</td>
                  <td className="py-2.5 px-3 text-right font-mono-num">{row.costRatio}%</td>
                  <td className="py-2.5 px-3 text-right font-mono-num font-semibold text-slate-900">
                    {row.compositeScore}
                  </td>
                  <td className={`py-2.5 px-3 text-center font-semibold ${gradeTextClass(row.grade)}`}>
                    {row.grade}级
                  </td>
                  <td className="py-2.5 px-3 text-slate-700 whitespace-nowrap">{row.quotaAdvice}</td>
                  <td
                    className={`py-2.5 px-3 text-right font-mono-num whitespace-nowrap ${
                      row.financialAdjustment >= 0 ? 'text-[#15803D]' : 'text-[#B91C1C]'
                    }`}
                  >
                    {row.financialAdjustment >= 0 ? '+' : ''}
                    {formatCurrencyCNY(row.financialAdjustment)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
