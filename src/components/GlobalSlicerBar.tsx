import { RotateCcw, SlidersHorizontal } from 'lucide-react';
import type { ScmCaseStudy, ScmRecord, SlicerState } from '../types/scm';

interface GlobalSlicerBarProps {
  cases: ScmCaseStudy[];
  activeCaseId: string;
  onSelectCase: (caseId: string) => void;
  records: ScmRecord[];
  slicer: SlicerState;
  onChangeSlicer: (next: SlicerState) => void;
  onResetSlicer: () => void;
}

export function GlobalSlicerBar({
  cases,
  activeCaseId,
  onSelectCase,
  records,
  slicer,
  onChangeSlicer,
  onResetSlicer,
}: GlobalSlicerBarProps) {
  const periods = ['全部周期', ...Array.from(new Set(records.map((r) => r.period))).sort()];

  const recordsInPeriod =
    slicer.period === '全部周期' ? records : records.filter((r) => r.period === slicer.period);
  const regions = ['全部区域', ...Array.from(new Set(recordsInPeriod.map((r) => r.region)))];

  const recordsInRegion =
    slicer.region === '全部区域'
      ? recordsInPeriod
      : recordsInPeriod.filter((r) => r.region === slicer.region);
  const categories = ['全部品类', ...Array.from(new Set(recordsInRegion.map((r) => r.category)))];

  const recordsInCategory =
    slicer.category === '全部品类'
      ? recordsInRegion
      : recordsInRegion.filter((r) => r.category === slicer.category);
  const suppliers = ['全部供应商', ...Array.from(new Set(recordsInCategory.map((r) => r.supplierName)))];

  const handlePeriodChange = (period: string) => {
    const pRecs = period === '全部周期' ? records : records.filter((r) => r.period === period);
    const nextRegion = pRecs.some((r) => r.region === slicer.region) ? slicer.region : '全部区域';
    const rRecs = nextRegion === '全部区域' ? pRecs : pRecs.filter((r) => r.region === nextRegion);
    const nextCategory = rRecs.some((r) => r.category === slicer.category) ? slicer.category : '全部品类';
    const cRecs = nextCategory === '全部品类' ? rRecs : rRecs.filter((r) => r.category === nextCategory);
    const nextSupplier = cRecs.some((r) => r.supplierName === slicer.supplier) ? slicer.supplier : '全部供应商';
    onChangeSlicer({ ...slicer, period, region: nextRegion, category: nextCategory, supplier: nextSupplier });
  };

  const handleRegionChange = (region: string) => {
    const rRecs = region === '全部区域' ? recordsInPeriod : recordsInPeriod.filter((r) => r.region === region);
    const nextCategory = rRecs.some((r) => r.category === slicer.category) ? slicer.category : '全部品类';
    const cRecs = nextCategory === '全部品类' ? rRecs : rRecs.filter((r) => r.category === nextCategory);
    const nextSupplier = cRecs.some((r) => r.supplierName === slicer.supplier) ? slicer.supplier : '全部供应商';
    onChangeSlicer({ ...slicer, region, category: nextCategory, supplier: nextSupplier });
  };

  const handleCategoryChange = (category: string) => {
    const cRecs = category === '全部品类' ? recordsInRegion : recordsInRegion.filter((r) => r.category === category);
    const nextSupplier = cRecs.some((r) => r.supplierName === slicer.supplier) ? slicer.supplier : '全部供应商';
    onChangeSlicer({ ...slicer, category, supplier: nextSupplier });
  };

  const isFiltered =
    slicer.period !== '全部周期' ||
    slicer.region !== '全部区域' ||
    slicer.category !== '全部品类' ||
    slicer.supplier !== '全部供应商' ||
    slicer.waiverMode !== 'net';

  return (
    <section
      aria-label="全局多维切片器"
      className="no-print bg-white border border-slate-200/80 rounded-lg px-4 py-3 mb-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex items-center gap-1.5 text-xs font-medium text-slate-600 pr-2 border-r border-slate-200 whitespace-nowrap shrink-0">
            <SlidersHorizontal className="w-3.5 h-3.5 text-[#0F766E]" />
            <span>全局切片器</span>
          </div>

          {/* 案例场景切片 */}
          <label className="flex items-center gap-1.5 text-xs text-slate-500 whitespace-nowrap">
            <span>场景</span>
            <select
              value={activeCaseId}
              onChange={(e) => onSelectCase(e.target.value)}
              className="bg-slate-50 border border-slate-200 rounded-md px-2.5 py-1.5 text-xs font-medium text-slate-800 focus:outline-none focus:border-[#0F766E] cursor-pointer max-w-[200px] truncate"
            >
              {cases.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.code} · {c.title}
                </option>
              ))}
            </select>
          </label>

          {/* 周期切片 */}
          <div className="flex items-center gap-1 bg-slate-100/80 p-0.5 rounded-md">
            {periods.map((p) => (
              <button
                key={p}
                type="button"
                onClick={() => handlePeriodChange(p)}
                className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  slicer.period === p
                    ? 'bg-white text-[#0F766E] shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {p}
              </button>
            ))}
          </div>

          {/* 区域切片 */}
          <label className="flex items-center gap-1.5 text-xs text-slate-500 whitespace-nowrap">
            <span>区域</span>
            <select
              value={slicer.region}
              onChange={(e) => handleRegionChange(e.target.value)}
              className="bg-slate-50 border border-slate-200 rounded-md px-2 py-1.5 text-xs text-slate-800 focus:outline-none focus:border-[#0F766E] cursor-pointer"
            >
              {regions.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>
          </label>

          {/* 品类切片 */}
          <label className="flex items-center gap-1.5 text-xs text-slate-500 whitespace-nowrap">
            <span>品类</span>
            <select
              value={slicer.category}
              onChange={(e) => handleCategoryChange(e.target.value)}
              className="bg-slate-50 border border-slate-200 rounded-md px-2 py-1.5 text-xs text-slate-800 focus:outline-none focus:border-[#0F766E] cursor-pointer"
            >
              {categories.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
          </label>

          {/* 供应商切片 */}
          <label className="flex items-center gap-1.5 text-xs text-slate-500 whitespace-nowrap">
            <span>主体</span>
            <select
              value={slicer.supplier}
              onChange={(e) => onChangeSlicer({ ...slicer, supplier: e.target.value })}
              className="bg-slate-50 border border-slate-200 rounded-md px-2 py-1.5 text-xs text-slate-800 focus:outline-none focus:border-[#0F766E] cursor-pointer max-w-[140px] truncate"
            >
              {suppliers.map((sup) => (
                <option key={sup} value={sup}>
                  {sup}
                </option>
              ))}
            </select>
          </label>
        </div>

        {/* 右侧口径切片与重置 */}
        <div className="flex items-center gap-2 shrink-0">
          <div className="flex items-center gap-1 bg-slate-100/80 p-0.5 rounded-md">
            <button
              type="button"
              onClick={() => onChangeSlicer({ ...slicer, waiverMode: 'net' })}
              className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                slicer.waiverMode === 'net'
                  ? 'bg-white text-[#0F766E] shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              净绩效（含豁免）
            </button>
            <button
              type="button"
              onClick={() => onChangeSlicer({ ...slicer, waiverMode: 'raw' })}
              className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                slicer.waiverMode === 'raw'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              原始毛绩效
            </button>
          </div>

          {isFiltered && (
            <button
              type="button"
              onClick={onResetSlicer}
              className="flex items-center gap-1 px-2.5 py-1.5 text-xs text-slate-600 hover:text-slate-900 border border-slate-200 rounded-md hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <RotateCcw className="w-3 h-3" />
              <span>重置</span>
            </button>
          )}
        </div>
      </div>
    </section>
  );
}
