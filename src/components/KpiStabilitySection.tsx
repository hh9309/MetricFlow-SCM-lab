import {
  Area,
  CartesianGrid,
  ComposedChart,
  Legend,
  Line,
  ReferenceArea,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { KpiKey, KpiTargets, MonthlyPoint } from '../types/scm';

interface KpiStabilitySectionProps {
  trend: MonthlyPoint[];
  focusKpi: KpiKey;
  onChangeFocusKpi: (kpi: KpiKey) => void;
  targets: KpiTargets;
  waiverMode: 'net' | 'raw';
}

const KPI_OPTIONS: Array<{ id: KpiKey; label: string; fullLabel: string; unit: string; decimals: number }> = [
  { id: 'otif', label: 'OTIF', fullLabel: 'OTIF 准时足额交付率', unit: '%', decimals: 1 },
  { id: 'dio', label: 'DIO', fullLabel: 'DIO 存货周转天数', unit: '天', decimals: 1 },
  { id: 'otd', label: 'OTD', fullLabel: 'OTD 订单交付周期', unit: '天', decimals: 1 },
  { id: 'ppm', label: 'PPM', fullLabel: 'PPM 来料百万件不良率', unit: ' PPM', decimals: 0 },
  { id: 'costRatio', label: 'Cost 成本占比', fullLabel: '履约成本占比', unit: '%', decimals: 2 },
];

interface TooltipPayloadItem {
  name?: string;
  value?: number;
  dataKey?: string;
  color?: string;
}

function StabilityTooltip({
  active,
  payload,
  label,
  unit,
  decimals,
  target,
  mean,
}: {
  active?: boolean;
  payload?: TooltipPayloadItem[];
  label?: string;
  unit: string;
  decimals: number;
  target: number;
  mean: number;
}) {
  if (!active || !payload || payload.length === 0) return null;

  const fmt = (v: number) => (decimals === 0 ? String(Math.round(v)) : v.toFixed(decimals));

  return (
    <div className="bg-white border border-slate-200 rounded-md px-3 py-2 shadow-sm text-xs text-slate-700">
      <div className="font-mono-num font-semibold text-slate-900 pb-1 mb-1 border-b border-slate-100">
        {label}
      </div>
      <div className="space-y-1 font-mono-num">
        {payload.map((entry) => (
          <div key={String(entry.dataKey)} className="flex items-center justify-between gap-4">
            <span className="text-slate-500">{entry.name}</span>
            <span className="font-semibold text-slate-900">
              {entry.value !== undefined ? `${fmt(entry.value)}${unit}` : '-'}
            </span>
          </div>
        ))}
        <div className="flex items-center justify-between gap-4 pt-1 border-t border-slate-100 text-[11px] text-slate-500">
          <span>6 期均值 / 目标</span>
          <span>
            {fmt(mean)}
            {unit} / {fmt(target)}
            {unit}
          </span>
        </div>
      </div>
    </div>
  );
}

export function KpiStabilitySection({
  trend,
  focusKpi,
  onChangeFocusKpi,
  targets,
  waiverMode,
}: KpiStabilitySectionProps) {
  if (trend.length === 0) return null;

  const meta = KPI_OPTIONS.find((k) => k.id === focusKpi) ?? KPI_OPTIONS[0];
  const target = targets[focusKpi];
  const fmt = (v: number) => (meta.decimals === 0 ? String(Math.round(v)) : v.toFixed(meta.decimals));

  const chartData = trend.map((pt) => {
    const value =
      focusKpi === 'otif'
        ? waiverMode === 'net'
          ? pt.otifNet
          : pt.otifRaw
        : pt[focusKpi];
    return {
      period: pt.period,
      value,
      rawOtif: pt.otifRaw,
    };
  });

  const values = chartData.map((d) => d.value);
  const n = values.length;
  const mean = values.reduce((acc, v) => acc + v, 0) / n;
  const variance = values.reduce((acc, v) => acc + (v - mean) ** 2, 0) / n;
  const stdDev = Math.sqrt(variance);
  const cvPct = mean !== 0 ? (stdDev / Math.abs(mean)) * 100 : 0;
  const minVal = Math.min(...values);
  const maxVal = Math.max(...values);
  const range = maxVal - minVal;

  const passCount = values.filter((v) => (focusKpi === 'otif' ? v >= target : v <= target)).length;

  const isStable = focusKpi === 'ppm' ? cvPct <= 10 : cvPct <= 2.5;
  const isModerate = focusKpi === 'ppm' ? cvPct <= 22 : cvPct <= 6.0;
  const stabilityLabel = isStable ? '稳态运行' : isModerate ? '轻度波动' : '波动显著';
  const stabilityColor = isStable
    ? 'text-[#15803D]'
    : isModerate
    ? 'text-[#B45309]'
    : 'text-[#B91C1C]';

  const bandLow = Math.max(0, mean - stdDev);
  const bandHigh = mean + stdDev;

  const allYValues = [
    ...values,
    ...(focusKpi === 'otif' && waiverMode === 'net' ? chartData.map((d) => d.rawOtif) : []),
    target,
    bandLow,
    bandHigh,
  ];
  const rawMin = Math.min(...allYValues);
  const rawMax = Math.max(...allYValues);
  const pad = Math.max((rawMax - rawMin) * 0.16, focusKpi === 'ppm' ? 25 : 0.8);
  const domainMin = Math.max(0, Number((rawMin - pad).toFixed(meta.decimals)));
  const domainMax = Number((rawMax + pad).toFixed(meta.decimals));

  const primarySeriesName =
    focusKpi === 'otif'
      ? waiverMode === 'net'
        ? '豁免后净 OTIF'
        : '原始毛 OTIF'
      : meta.fullLabel;

  return (
    <section className="bg-white border border-slate-200/80 rounded-lg p-5">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-sm font-semibold text-slate-900">近 6 个月焦点 KPI 历史走势与稳定性评估</h3>
            <span className="text-xs text-slate-400">·</span>
            <span className={`text-xs font-medium ${stabilityColor}`}>{stabilityLabel}</span>
          </div>
          <p className="text-xs text-slate-500 mt-0.5">
            基于 Recharts 绘制 {trend[0].period} 至 {trend[trend.length - 1].period} 滚动趋势，浅绿阴影带为 ±1σ 正常波动区间，虚线标注 6 期均值与目标基线
          </p>
        </div>

        <div className="flex items-center gap-1 bg-slate-100 p-0.5 rounded-md">
          {KPI_OPTIONS.map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => onChangeFocusKpi(opt.id)}
              className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                focusKpi === opt.id ? 'bg-white text-[#0F766E] shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      {/* 稳定性统计指标条 */}
      <div className="grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-slate-200 border-y border-slate-200 mb-4 text-xs">
        <div className="py-2.5 px-3 first:pl-0">
          <div className="text-slate-500">6 期均值 vs 目标</div>
          <div className="mt-1 font-mono-num text-sm font-semibold text-slate-900">
            {fmt(mean)}
            {meta.unit}{' '}
            <span className="text-xs font-normal text-slate-400">
              / 目标 {fmt(target)}
              {meta.unit}
            </span>
          </div>
        </div>
        <div className="py-2.5 px-3">
          <div className="text-slate-500">标准差 (σ) / 极差波动</div>
          <div className="mt-1 font-mono-num text-sm font-semibold text-slate-900">
            ±{stdDev.toFixed(meta.decimals === 0 ? 1 : meta.decimals)}
            {meta.unit}{' '}
            <span className="text-xs font-normal text-slate-400">
              （极差 {fmt(range)}
              {meta.unit}）
            </span>
          </div>
        </div>
        <div className="py-2.5 px-3">
          <div className="text-slate-500">变异系数 (CV)</div>
          <div className="mt-1 font-mono-num text-sm font-semibold text-slate-900">
            {cvPct.toFixed(1)}%{' '}
            <span className={`text-xs font-normal ${stabilityColor}`}>· {stabilityLabel}</span>
          </div>
        </div>
        <div className="py-2.5 px-3 last:pr-0">
          <div className="text-slate-500">近 6 期达标频次</div>
          <div className="mt-1 font-mono-num text-sm font-semibold text-slate-900">
            {passCount} / {n} 个月{' '}
            <span className="text-xs font-normal text-slate-400">
              （区间 {fmt(minVal)} ~ {fmt(maxVal)}
              {meta.unit}）
            </span>
          </div>
        </div>
      </div>

      {/* Recharts 6个月历史趋势与波动区间图 */}
      <div className="w-full h-[270px]">
        <ResponsiveContainer width="100%" height="100%" minWidth={0}>
          <ComposedChart data={chartData} margin={{ top: 12, right: 20, left: 4, bottom: 4 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
            <XAxis
              dataKey="period"
              tick={{ fill: '#64748B', fontSize: 11 }}
              axisLine={{ stroke: '#CBD5E1' }}
              tickLine={false}
            />
            <YAxis
              domain={[domainMin, domainMax]}
              width={50}
              tick={{ fill: '#64748B', fontSize: 11 }}
              axisLine={false}
              tickLine={false}
              tickFormatter={(v: number) =>
                meta.decimals === 0 ? String(Math.round(v)) : v.toFixed(1)
              }
            />
            <Tooltip
              content={
                <StabilityTooltip
                  unit={meta.unit}
                  decimals={meta.decimals}
                  target={target}
                  mean={mean}
                />
              }
            />
            <Legend wrapperStyle={{ fontSize: 11, paddingTop: 6 }} />
            <ReferenceArea
              y1={bandLow}
              y2={bandHigh}
              fill="#0F766E"
              fillOpacity={0.07}
              ifOverflow="extendDomain"
            />
            <ReferenceLine
              y={target}
              stroke="#B45309"
              strokeDasharray="5 4"
              strokeWidth={1.5}
              label={{
                value: `目标基线 ${fmt(target)}${meta.unit}`,
                position: 'insideTopRight',
                fill: '#B45309',
                fontSize: 11,
              }}
            />
            <ReferenceLine
              y={mean}
              stroke="#64748B"
              strokeDasharray="3 3"
              strokeWidth={1.2}
              label={{
                value: `6期均值 ${fmt(mean)}${meta.unit}`,
                position: 'insideBottomRight',
                fill: '#64748B',
                fontSize: 11,
              }}
            />
            <Area
              type="monotone"
              dataKey="value"
              name={primarySeriesName}
              stroke="#0F766E"
              strokeWidth={2.2}
              fill="#0F766E"
              fillOpacity={0.1}
              dot={{ r: 3.5, fill: '#FFFFFF', stroke: '#0F766E', strokeWidth: 2 }}
              activeDot={{ r: 5.5, fill: '#0F766E', stroke: '#FFFFFF', strokeWidth: 2 }}
            />
            {focusKpi === 'otif' && waiverMode === 'net' && (
              <Line
                type="monotone"
                dataKey="rawOtif"
                name="原始毛 OTIF"
                stroke="#94A3B8"
                strokeWidth={1.6}
                strokeDasharray="4 3"
                dot={{ r: 2.5, fill: '#94A3B8' }}
              />
            )}
          </ComposedChart>
        </ResponsiveContainer>
      </div>
    </section>
  );
}
