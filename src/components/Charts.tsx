import { useState } from 'react';
import type {
  HeatmapCell,
  KpiKey,
  KpiTargets,
  MonthlyPoint,
  RootCauseContributor,
  SupplierScoreRow,
} from '../types/scm';

export function Sparkline({
  values,
  color = '#0F766E',
  height = 28,
}: {
  values: number[];
  color?: string;
  height?: number;
}) {
  if (values.length < 2) return null;
  const w = 110;
  const h = height;
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;
  const pad = 3;

  const pts = values.map((v, i) => {
    const x = pad + (i / (values.length - 1)) * (w - pad * 2);
    const y = h - pad - ((v - min) / span) * (h - pad * 2);
    return { x, y };
  });

  const linePath = pts.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ');
  const areaPath = `${linePath} L ${pts[pts.length - 1].x.toFixed(1)} ${h} L ${pts[0].x.toFixed(1)} ${h} Z`;

  return (
    <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} className="overflow-visible shrink-0" aria-hidden="true">
      <path d={areaPath} fill={color} fillOpacity={0.08} />
      <path d={linePath} fill="none" stroke={color} strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" />
      <circle cx={pts[pts.length - 1].x} cy={pts[pts.length - 1].y} r={2.3} fill={color} />
    </svg>
  );
}

export function DualTrendChart({
  trend,
  kpiKey,
  targetValue,
  waiverMode,
}: {
  trend: MonthlyPoint[];
  kpiKey: KpiKey;
  targetValue: number;
  waiverMode: 'net' | 'raw';
}) {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const width = 560;
  const height = 220;
  const padL = 44;
  const padR = 18;
  const padT = 18;
  const padB = 30;
  const chartW = width - padL - padR;
  const chartH = height - padT - padB;

  const getVal = (p: MonthlyPoint) => {
    if (kpiKey === 'otif') return waiverMode === 'net' ? p.otifNet : p.otifRaw;
    return p[kpiKey];
  };

  const primaryVals = trend.map(getVal);
  const secondaryVals = kpiKey === 'otif' ? trend.map((p) => p.otifRaw) : [];
  const allVals = [...primaryVals, ...secondaryVals, targetValue];
  const rawMin = Math.min(...allVals);
  const rawMax = Math.max(...allVals);
  const margin = (rawMax - rawMin || 5) * 0.18;
  const minY = Math.max(0, rawMin - margin);
  const maxY = rawMax + margin;
  const spanY = maxY - minY || 1;

  const xOf = (i: number) => padL + (i / Math.max(1, trend.length - 1)) * chartW;
  const yOf = (v: number) => padT + chartH - ((v - minY) / spanY) * chartH;

  const primaryPts = primaryVals.map((v, i) => ({ x: xOf(i), y: yOf(v), v }));
  const linePath = primaryPts.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ');
  const areaPath = `${linePath} L ${primaryPts[primaryPts.length - 1].x.toFixed(1)} ${padT + chartH} L ${primaryPts[0].x.toFixed(1)} ${padT + chartH} Z`;

  const rawPts =
    kpiKey === 'otif' && waiverMode === 'net'
      ? trend.map((p, i) => ({ x: xOf(i), y: yOf(p.otifRaw), v: p.otifRaw }))
      : [];
  const rawPath = rawPts.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ');

  const targetY = yOf(targetValue);
  const ticks = [0, 0.33, 0.66, 1].map((t) => minY + t * spanY);

  const unit = kpiKey === 'otif' || kpiKey === 'costRatio' ? '%' : kpiKey === 'ppm' ? '' : '天';

  return (
    <div className="relative w-full">
      <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-auto overflow-visible">
        {/* Horizontal Grid */}
        {ticks.map((tick, idx) => {
          const y = yOf(tick);
          return (
            <g key={idx}>
              <line x1={padL} y1={y} x2={width - padR} y2={y} stroke="#E2E8F0" strokeWidth={1} strokeDasharray="3 3" />
              <text x={padL - 8} y={y + 3.5} textAnchor="end" className="fill-slate-400 text-[10px] font-mono-num">
                {kpiKey === 'ppm' ? Math.round(tick) : tick.toFixed(1)}
              </text>
            </g>
          );
        })}

        {/* Target line */}
        <line
          x1={padL}
          y1={targetY}
          x2={width - padR}
          y2={targetY}
          stroke="#B45309"
          strokeWidth={1.2}
          strokeDasharray="5 4"
        />
        <text x={width - padR} y={targetY - 5} textAnchor="end" className="fill-[#B45309] text-[10px] font-medium">
          目标基线 {targetValue}{unit}
        </text>

        {/* Area */}
        <path d={areaPath} fill="#0F766E" fillOpacity={0.07} />

        {/* Secondary raw OTIF line when viewing Net OTIF */}
        {rawPath && (
          <path
            d={rawPath}
            fill="none"
            stroke="#94A3B8"
            strokeWidth={1.5}
            strokeDasharray="4 3"
          />
        )}

        {/* Primary line */}
        <path d={linePath} fill="none" stroke="#0F766E" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" />

        {/* Points & X Labels */}
        {trend.map((p, i) => {
          const pt = primaryPts[i];
          const isHovered = hoverIdx === i;
          return (
            <g
              key={p.period}
              onMouseEnter={() => setHoverIdx(i)}
              onMouseLeave={() => setHoverIdx(null)}
              className="cursor-pointer"
            >
              <rect x={pt.x - 24} y={padT} width={48} height={chartH} fill="transparent" />
              {isHovered && (
                <line x1={pt.x} y1={padT} x2={pt.x} y2={padT + chartH} stroke="#CBD5E1" strokeWidth={1} />
              )}
              {rawPts[i] && (
                <circle cx={rawPts[i].x} cy={rawPts[i].y} r={isHovered ? 3.5 : 2.5} fill="#94A3B8" />
              )}
              <circle
                cx={pt.x}
                cy={pt.y}
                r={isHovered ? 4.8 : 3.2}
                fill="#FFFFFF"
                stroke="#0F766E"
                strokeWidth={2}
              />
              <text x={pt.x} y={height - 8} textAnchor="middle" className="fill-slate-500 text-[10px] font-mono-num">
                {p.period.slice(2)}
              </text>
            </g>
          );
        })}
      </svg>

      {hoverIdx !== null && trend[hoverIdx] && (
        <div className="mt-2 flex flex-wrap items-center justify-between gap-2 px-3 py-1.5 bg-slate-50 border border-slate-200/80 rounded text-xs text-slate-700">
          <span className="font-mono-num font-medium">{trend[hoverIdx].period}</span>
          <div className="flex items-center gap-4 tabular-nums">
            <span>
              当前口径：<strong className="text-[#0F766E]">{primaryVals[hoverIdx]}{unit}</strong>
            </span>
            {kpiKey === 'otif' && waiverMode === 'net' && (
              <span className="text-slate-500">
                原始毛值：{trend[hoverIdx].otifRaw}%（豁免差 +{(trend[hoverIdx].otifNet - trend[hoverIdx].otifRaw).toFixed(1)}%）
              </span>
            )}
            <span className="text-slate-500">目标：{targetValue}{unit}</span>
          </div>
        </div>
      )}
    </div>
  );
}

export function HeatmapMatrix({
  categories,
  regions,
  cells,
  selectedMetric,
  targets,
  activeCategory,
  activeRegion,
  onSelectCell,
}: {
  categories: string[];
  regions: string[];
  cells: HeatmapCell[];
  selectedMetric: KpiKey | 'compositeScore';
  targets: KpiTargets;
  activeCategory: string;
  activeRegion: string;
  onSelectCell: (category: string, region: string) => void;
}) {
  if (categories.length === 0 || regions.length === 0) {
    return (
      <div className="py-10 text-center text-xs text-slate-500">
        当前切片条件下暂无交叉分布数据。
      </div>
    );
  }

  const getCellStyle = (cell: HeatmapCell) => {
    const score = cell.compositeScore;
    if (score >= 88) {
      return {
        bg: 'bg-[#ECFDF5] hover:bg-[#D1FAE5]/70 border-[#A7F3D0]',
        text: 'text-[#065F46]',
        status: '达标',
      };
    }
    if (score >= 76) {
      return {
        bg: 'bg-[#FFFBEB] hover:bg-[#FEF3C7]/70 border-[#FDE68A]',
        text: 'text-[#92400E]',
        status: '预警',
      };
    }
    return {
      bg: 'bg-[#FEF2F2] hover:bg-[#FEE2E2]/70 border-[#FECACA]',
      text: 'text-[#991B1B]',
      status: '异常',
    };
  };

  const formatMetricVal = (cell: HeatmapCell) => {
    if (selectedMetric === 'compositeScore') return `${cell.compositeScore} 分`;
    if (selectedMetric === 'otif') return `${cell.otif}%`;
    if (selectedMetric === 'dio') return `${cell.dio} 天`;
    if (selectedMetric === 'otd') return `${cell.otd} 天`;
    if (selectedMetric === 'ppm') return `${cell.ppm} PPM`;
    return `${cell.costRatio}%`;
  };

  const getSubBenchmark = (cell: HeatmapCell) => {
    if (selectedMetric === 'compositeScore') return `OTIF ${cell.otif}% · ${cell.count}单`;
    const tgt = targets[selectedMetric];
    const unit = selectedMetric === 'otif' || selectedMetric === 'costRatio' ? '%' : selectedMetric === 'ppm' ? '' : '天';
    return `目标 ${tgt}${unit} · 综合 ${cell.compositeScore}分`;
  };

  return (
    <div className="overflow-x-auto">
      <table className="w-full border-separate border-spacing-1.5 text-left">
        <thead>
          <tr>
            <th className="py-1.5 px-2 text-xs font-medium text-slate-500 w-32">品类 \ 区域</th>
            {regions.map((reg) => (
              <th key={reg} className="py-1.5 px-2 text-xs font-medium text-slate-600 text-center">
                {reg}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {categories.map((cat) => (
            <tr key={cat}>
              <td className="py-2 px-2 text-xs font-medium text-slate-800 whitespace-nowrap">{cat}</td>
              {regions.map((reg) => {
                const cell = cells.find((c) => c.category === cat && c.region === reg);
                if (!cell) {
                  return (
                    <td
                      key={reg}
                      className="h-16 rounded-md border border-dashed border-slate-200 bg-slate-50/60 text-center text-[11px] text-slate-400"
                    >
                      无样本
                    </td>
                  );
                }
                const st = getCellStyle(cell);
                const isSelected = activeCategory === cat && activeRegion === reg;
                return (
                  <td key={reg} className="p-0">
                    <button
                      type="button"
                      onClick={() => onSelectCell(cat, reg)}
                      className={`w-full h-16 px-3 py-2 rounded-md border text-left transition-all cursor-pointer ${st.bg} ${
                        isSelected ? 'ring-2 ring-[#0F766E] ring-offset-1' : ''
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className={`text-sm font-semibold font-mono-num ${st.text}`}>
                          {formatMetricVal(cell)}
                        </span>
                        <span className={`text-[11px] font-medium ${st.text}`}>{st.status}</span>
                      </div>
                      <div className="text-[11px] text-slate-600 mt-1 truncate font-mono-num">
                        {getSubBenchmark(cell)}
                      </div>
                    </button>
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function ContributionBarChart({
  items,
  unit,
  selectedKey,
  onSelect,
}: {
  items: RootCauseContributor[];
  unit: string;
  selectedKey: string | null;
  onSelect: (item: RootCauseContributor) => void;
}) {
  if (items.length === 0) {
    return <div className="py-8 text-center text-xs text-slate-500">当前筛选范围无拖累贡献项。</div>;
  }

  return (
    <div className="space-y-2.5">
      {items.map((item, idx) => {
        const isSelected = selectedKey === item.key;
        const barPct = Math.max(4, item.gapContributionPct);
        const hasDrag = item.impactMagnitude > 0;
        return (
          <button
            key={item.key}
            type="button"
            onClick={() => onSelect(item)}
            className={`w-full text-left p-3 rounded-md border transition-colors cursor-pointer ${
              isSelected
                ? 'bg-[#0F766E]/5 border-[#0F766E]/40'
                : 'bg-white border-slate-200/80 hover:bg-slate-50/80'
            }`}
          >
            <div className="flex items-center justify-between gap-3 mb-1.5">
              <div className="min-w-0">
                <div className="flex items-center gap-2 text-sm font-medium text-slate-900 truncate">
                  <span className="text-xs font-mono-num text-slate-400">0{idx + 1}.</span>
                  <span className="truncate">{item.label}</span>
                  <span className="text-xs text-slate-400 font-normal truncate">· {item.subLabel}</span>
                </div>
              </div>
              <div className="flex items-center gap-3 shrink-0 font-mono-num text-xs">
                <span className={hasDrag ? 'text-[#B91C1C] font-semibold' : 'text-[#15803D] font-medium'}>
                  实测 {item.metricValue}{unit}
                </span>
                <span className="text-slate-500">
                  拖累占比 {item.gapContributionPct}%
                </span>
              </div>
            </div>
            <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden">
              <div
                className={`h-full rounded-full transition-all duration-300 ${
                  hasDrag ? 'bg-[#D97706]' : 'bg-[#0F766E]'
                }`}
                style={{ width: `${hasDrag ? barPct : 6}%` }}
              />
            </div>
            <div className="mt-1.5 flex items-center justify-between text-[11px] text-slate-500">
              <span>主导根因：{item.primaryTag}</span>
              <span>样本 {item.recordCount} 笔</span>
            </div>
          </button>
        );
      })}
    </div>
  );
}

export function SupplierScatterPlot({
  rows,
  selectedId,
  onSelect,
}: {
  rows: SupplierScoreRow[];
  selectedId: string | null;
  onSelect: (row: SupplierScoreRow) => void;
}) {
  if (rows.length === 0) return null;
  const width = 460;
  const height = 230;
  const padL = 42;
  const padR = 20;
  const padT = 18;
  const padB = 32;
  const w = width - padL - padR;
  const h = height - padT - padB;

  const maxGmv = Math.max(...rows.map((r) => r.totalGmv), 1000000);
  const minScore = 50;
  const maxScore = 100;

  const xOf = (score: number) => padL + ((Math.max(minScore, Math.min(maxScore, score)) - minScore) / (maxScore - minScore)) * w;
  const yOf = (gmv: number) => padT + h - (gmv / maxGmv) * h;

  const gradeColor = (grade: SupplierScoreRow['grade']) => {
    if (grade === 'A') return '#0F766E';
    if (grade === 'B') return '#2563EB';
    if (grade === 'C') return '#D97706';
    return '#DC2626';
  };

  return (
    <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-auto overflow-visible">
      {/* Quadrant lines: Score=80, GMV=50% */}
      <line x1={xOf(80)} y1={padT} x2={xOf(80)} y2={padT + h} stroke="#CBD5E1" strokeDasharray="4 3" />
      <line x1={padL} y1={padT + h / 2} x2={width - padR} y2={padT + h / 2} stroke="#CBD5E1" strokeDasharray="4 3" />

      {/* Axes */}
      <line x1={padL} y1={padT + h} x2={width - padR} y2={padT + h} stroke="#94A3B8" strokeWidth={1} />
      <line x1={padL} y1={padT} x2={padL} y2={padT + h} stroke="#94A3B8" strokeWidth={1} />

      {/* Quadrant labels */}
      <text x={padL + 6} y={padT + 12} className="fill-rose-600/80 text-[10px]">高金额 · 整改警示区</text>
      <text x={width - padR - 6} y={padT + 12} textAnchor="end" className="fill-[#0F766E] text-[10px]">高金额 · 战略增配区</text>

      {/* X ticks */}
      {[50, 65, 80, 90, 100].map((s) => (
        <text key={s} x={xOf(s)} y={height - 10} textAnchor="middle" className="fill-slate-400 text-[10px] font-mono-num">
          {s}分
        </text>
      ))}
      <text x={padL - 6} y={padT + 8} textAnchor="end" className="fill-slate-400 text-[10px]">采购额</text>

      {rows.map((r) => {
        const cx = xOf(r.compositeScore);
        const cy = yOf(r.totalGmv);
        const isSel = selectedId === r.supplierId;
        const c = gradeColor(r.grade);
        return (
          <g key={r.supplierId} onClick={() => onSelect(r)} className="cursor-pointer">
            <circle
              cx={cx}
              cy={cy}
              r={isSel ? 8.5 : 6.5}
              fill={c}
              fillOpacity={0.2}
              stroke={c}
              strokeWidth={isSel ? 2.5 : 1.6}
            />
            <text
              x={cx}
              y={cy - 10}
              textAnchor="middle"
              className="fill-slate-700 text-[10px] font-medium"
            >
              {r.supplierName.slice(0, 5)}
            </text>
          </g>
        );
      })}
    </svg>
  );
}
