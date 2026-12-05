import { useMemo, useState } from 'react';
import {
  Check,
  Database,
  Download,
  FileCode2,
  FileText,
  Maximize2,
  Printer,
  X,
} from 'lucide-react';
import {
  computeHeatmapMatrix,
  computeKpiSummary,
  computeRootCauseContributors,
  computeSupplierScorecards,
  formatCurrencyCNY,
} from '../utils/scmEngine';
import type {
  CapaItem,
  CapaStatus,
  KpiKey,
  ScmCaseStudy,
  ScmRecord,
  ScmWeights,
  SlicerState,
} from '../types/scm';

interface ExportViewProps {
  allCases: ScmCaseStudy[];
  activeCase: ScmCaseStudy;
  filteredRecords: ScmRecord[];
  weights: ScmWeights;
  slicer: SlicerState;
  capas: CapaItem[];
  onSelectCase: (caseId: string) => void;
}

const CAPA_STATUS_LABEL: Record<CapaStatus, string> = {
  pending_response: '待响应',
  root_cause_confirmed: '根因已锁定',
  in_execution: '整改执行中',
  next_cycle_verify: '下周期核验',
  closed: '已闭环',
};

const KPI_NAME_LABEL: Record<KpiKey, string> = {
  otif: 'OTIF 准时足额率',
  dio: 'DIO 存货周转天数',
  otd: 'OTD 订单交付周期',
  ppm: 'PPM 来料不良率',
  costRatio: '履约成本占比',
};

function escapeCsvCell(val: string | number | boolean | undefined | null): string {
  const s = val === undefined || val === null ? '' : String(val);
  if (/[",\n\r]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

function downloadBlob(content: string, filename: string, mimeType: string, withUtf8Bom = false) {
  const payload = withUtf8Bom ? '\uFEFF' + content : content;
  const blob = new Blob([payload], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

function buildRawCaseCsv(targetCase: ScmCaseStudy, includeCaseCols = false): string {
  const baseHeaders = [
    '记录ID',
    '统计周期',
    '区域',
    '品类',
    '供应商ID',
    '供应商名称',
    '物流线路',
    'SKU编码',
    '订单数量',
    '交付数量',
    '原始是否准时',
    '是否足额',
    '实际OTD(天)',
    '目标OTD(天)',
    '来料不良(PPM)',
    '库存周转DIO(天)',
    '履约成本(元)',
    '结算GMV(元)',
    '根因标签',
    '豁免状态',
    '豁免原因',
    '豁免天数',
  ];
  const headers = includeCaseCols ? ['案例编号', '案例名称', '所属行业', ...baseHeaders] : baseHeaders;

  const rows = targetCase.records.map((r) => {
    const baseRow = [
      r.id,
      r.period,
      r.region,
      r.category,
      r.supplierId,
      r.supplierName,
      r.route,
      r.sku,
      r.orderQty,
      r.deliveredQty,
      r.onTimeRaw ? '是' : '否',
      r.inFull ? '是' : '否',
      r.otdDays,
      r.targetOtdDays,
      r.defectPpm,
      r.inventoryDaysDio,
      r.fulfillmentCost,
      r.gmvRevenue,
      r.rootCauseTag,
      r.waiverStatus,
      r.waiverReason ?? '',
      r.waiverDays ?? '',
    ];
    const fullRow = includeCaseCols
      ? [targetCase.code, targetCase.title, targetCase.industry, ...baseRow]
      : baseRow;
    return fullRow.map(escapeCsvCell).join(',');
  });

  return [headers.map(escapeCsvCell).join(','), ...rows].join('\n');
}

function getScoreVerdict(score: number): string {
  if (score >= 90) return '卓越（A 级稳态运行）';
  if (score >= 82) return '达标（B 级可控波动）';
  if (score >= 70) return '预警（C 级需专项督办）';
  return '高危（D 级强制整改）';
}

export function ExportView({
  allCases,
  activeCase,
  filteredRecords,
  weights,
  slicer,
  capas,
  onSelectCase,
}: ExportViewProps) {
  const [reportType, setReportType] = useState<'executive' | 'scorecard' | 'capa'>('executive');
  const [previewMode, setPreviewMode] = useState<'formatted' | 'markdown'>('formatted');
  const [fullscreenOpen, setFullscreenOpen] = useState(false);

  const summary = useMemo(
    () => computeKpiSummary(filteredRecords, activeCase.targets, weights, slicer.waiverMode),
    [filteredRecords, activeCase.targets, weights, slicer.waiverMode]
  );

  const scorecards = useMemo(
    () => computeSupplierScorecards(filteredRecords, activeCase.targets, weights, slicer.waiverMode),
    [filteredRecords, activeCase.targets, weights, slicer.waiverMode]
  );

  const heatmap = useMemo(
    () => computeHeatmapMatrix(filteredRecords, activeCase.targets, weights, slicer.waiverMode),
    [filteredRecords, activeCase.targets, weights, slicer.waiverMode]
  );

  // Identify weakest sub-score KPI for Section 05 root cause attribution
  const weakestKpi: KpiKey = useMemo(() => {
    const entries: Array<[KpiKey, number]> = [
      ['otif', summary.subScores.otif],
      ['dio', summary.subScores.dio],
      ['otd', summary.subScores.otd],
      ['ppm', summary.subScores.ppm],
      ['costRatio', summary.subScores.costRatio],
    ];
    entries.sort((a, b) => a[1] - b[1]);
    return entries[0][0];
  }, [summary.subScores]);

  const topContributors = useMemo(
    () =>
      computeRootCauseContributors(
        filteredRecords,
        weakestKpi,
        activeCase.targets,
        slicer.waiverMode,
        'supplierName'
      ).slice(0, 4),
    [filteredRecords, weakestKpi, activeCase.targets, slicer.waiverMode]
  );

  const caseCapas = useMemo(
    () => capas.filter((c) => c.caseId === activeCase.id),
    [capas, activeCase.id]
  );

  const waiverRecords = useMemo(
    () => filteredRecords.filter((r) => r.waiverStatus !== 'none'),
    [filteredRecords]
  );

  const trendFirst = activeCase.monthlyTrend[0];
  const trendLast = activeCase.monthlyTrend[activeCase.monthlyTrend.length - 1];
  const openCapas = caseCapas.filter((c) => c.status !== 'closed');

  const markdownContent = useMemo(() => {
    const kpiRows = [
      `| OTIF 准时足额率 | ${summary.otif}% | ≥${activeCase.targets.otif}% | ${summary.momDelta.otif >= 0 ? '+' : ''}${summary.momDelta.otif}% | ${weights.otif}% | ${summary.subScores.otif} 分 |`,
      `| DIO 存货周转天数 | ${summary.dio} 天 | ≤${activeCase.targets.dio} 天 | ${summary.momDelta.dio >= 0 ? '+' : ''}${summary.momDelta.dio} 天 | ${weights.dio}% | ${summary.subScores.dio} 分 |`,
      `| OTD 订单交付周期 | ${summary.otd} 天 | ≤${activeCase.targets.otd} 天 | ${summary.momDelta.otd >= 0 ? '+' : ''}${summary.momDelta.otd} 天 | ${weights.otd}% | ${summary.subScores.otd} 分 |`,
      `| PPM 来料不良率 | ${summary.ppm} PPM | ≤${activeCase.targets.ppm} PPM | ${summary.momDelta.ppm >= 0 ? '+' : ''}${summary.momDelta.ppm} | ${weights.ppm}% | ${summary.subScores.ppm} 分 |`,
      `| 履约成本占比 | ${summary.costRatio}% | ≤${activeCase.targets.costRatio}% | ${summary.momDelta.costRatio >= 0 ? '+' : ''}${summary.momDelta.costRatio}% | ${weights.costRatio}% | ${summary.subScores.costRatio} 分 |`,
    ];

    const trendRows = activeCase.monthlyTrend.map(
      (pt) => `| ${pt.period} | ${pt.otifRaw}% | ${pt.otifNet}% | ${pt.dio} 天 | ${pt.otd} 天 | ${pt.ppm} | ${pt.costRatio}% |`
    );

    const matrixRows = heatmap.cells.map(
      (cell) =>
        `| ${cell.region} | ${cell.category} | ${cell.count} | ${cell.otif}% | ${cell.dio} 天 | ${cell.costRatio}% | ${cell.compositeScore} 分 |`
    );

    const contributorRows = topContributors.map(
      (c) =>
        `- **${c.label}**（${c.subLabel}）：实绩 ${c.metricValue} vs 目标 ${c.targetValue}，负向拖累贡献 **${c.gapContributionPct}%**；主因「${c.primaryTag}」，建议：${c.suggestedAction}`
    );

    const scorecardRows = scorecards.map(
      (r) =>
        `| ${r.supplierName} | ${r.category} | ${r.otif}% | ${r.dio}天 | ${r.otd}天 | ${r.ppm} | ${r.costRatio}% | ${r.compositeScore} | ${r.grade}级 | ${r.quotaAdvice} | ${formatCurrencyCNY(r.financialAdjustment)} |`
    );

    const capaRows = caseCapas.map(
      (c) =>
        `| ${c.id} | ${c.targetName} | ${c.kpiKey.toUpperCase()} | ${CAPA_STATUS_LABEL[c.status]} | ${c.owner} | ${c.dueDate} | ${c.baselineValue} → ${c.targetValue}${c.verifiedNextCycleValue !== undefined ? `（实绩 ${c.verifiedNextCycleValue}）` : ''} | ${c.actionPlan} |`
    );

    return [
      `# MetricFlow SCM 供应链经营评审报告`,
      ``,
      `## 01. 执行摘要与评估边界`,
      `- **案例编号与场景**：${activeCase.code} · ${activeCase.title}（${activeCase.industry}）`,
      `- **当前切片范围**：周期=${slicer.period} | 区域=${slicer.region} | 品类=${slicer.category} | 供应商=${slicer.supplier} | 统计口径=${slicer.waiverMode === 'net' ? '豁免后净绩效' : '原始毛绩效'}`,
      `- **核心业务痛点**：${activeCase.painPoint}`,
      `- **经营治理目标**：${activeCase.objective}`,
      `- **切片运营规模**：有效样本 ${summary.recordCount} 笔（核准豁免 ${summary.waivedCount} 笔）· 结算 GMV ${formatCurrencyCNY(summary.totalGmv)} · 履约成本 ${formatCurrencyCNY(summary.totalCost)}`,
      `- **加权综合健康度**：**${summary.compositeScore} 分**（${getScoreVerdict(summary.compositeScore)}）`,
      ``,
      `## 02. 核心 KPI 达成矩阵与分项代数得分`,
      `> 口径比对：当前切片原始毛 OTIF 为 ${summary.otifRaw}%，按选定口径核算 OTIF 为 ${summary.otif}%。`,
      ``,
      `| 考核指标 | 当前实绩 | 目标基线 | 环比变化 | 权重 | 单项代数得分 |`,
      `| --- | --- | --- | --- | --- | --- |`,
      ...kpiRows,
      ``,
      `## 03. 六个月滚动趋势与豁免口径核验`,
      trendFirst && trendLast
        ? `- **6 期趋势演进（${trendFirst.period} → ${trendLast.period}）**：净 OTIF ${trendFirst.otifNet}% → ${trendLast.otifNet}%；DIO ${trendFirst.dio}天 → ${trendLast.dio}天；履约成本占比 ${trendFirst.costRatio}% → ${trendLast.costRatio}%。`
        : '',
      `- **豁免核验状态**：当前切片含 ${waiverRecords.length} 条非责任延误申报单据（已核准 ${summary.waivedCount} 条）。`,
      ``,
      `| 周期 | 毛 OTIF | 净 OTIF | DIO | OTD | PPM | 履约成本占比 |`,
      `| --- | --- | --- | --- | --- | --- | --- |`,
      ...trendRows,
      ``,
      `## 04. 区域 × 品类交叉切片健康度矩阵`,
      `| 区域 | 品类 | 订单数 | OTIF | DIO | 成本占比 | 交叉健康分 |`,
      `| --- | --- | --- | --- | --- | --- | --- |`,
      ...(matrixRows.length > 0 ? matrixRows : ['| 暂无数据 | - | 0 | - | - | - | - |']),
      ``,
      `## 05. 异常根因下钻与供应商计分卡对账`,
      `### 5.1 最薄弱指标归因下钻（${KPI_NAME_LABEL[weakestKpi]} · 单项 ${summary.subScores[weakestKpi]} 分）`,
      ...(contributorRows.length > 0 ? contributorRows : ['- 当前切片下各项指标均达到目标基线，无显著负向贡献项。']),
      ``,
      `### 5.2 供应商多维计分卡与配额/奖惩对账`,
      `| 供应商 | 品类 | OTIF | DIO | OTD | PPM | 成本占比 | 综合分 | 分级 | 配额建议 | 奖惩对账 |`,
      `| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |`,
      ...(scorecardRows.length > 0 ? scorecardRows : ['| 暂无供应商记录 | - | - | - | - | - | - | - | - | - | - |']),
      ``,
      `## 06. CAPA 改善闭环台账与下周期行动决议`,
      `| CAPA 编号 | 责任主体 | 异常指标 | 状态 | 责任人 | 截止日期 | 基线 → 目标 / 核验 | 整改措施 |`,
      `| --- | --- | --- | --- | --- | --- | --- | --- |`,
      ...(capaRows.length > 0 ? capaRows : ['| 暂无 | - | - | - | - | - | - | 当前案例暂无 CAPA 任务 |']),
      ``,
      `- **下周期经营决议**：重点跟进 ${openCapas.length} 项未闭环 CAPA（优先督办：${openCapas[0]?.targetName ?? scorecards[0]?.supplierName ?? '核心瓶颈节点'}），力争下月综合健康度提升至 ≥88 分。`,
    ]
      .filter((line) => line !== undefined)
      .join('\n');
  }, [
    activeCase,
    caseCapas,
    heatmap.cells,
    openCapas,
    scorecards,
    slicer,
    summary,
    topContributors,
    trendFirst,
    trendLast,
    waiverRecords.length,
    weakestKpi,
    weights,
  ]);

  const handleExportCsv = () => {
    let csv = '';
    if (reportType === 'capa') {
      const header = 'CAPA编号,责任主体,异常指标,触发原因,责任人,截止日期,状态,基线值,目标值,下周期核验值,整改计划';
      const rows = caseCapas.map((c) =>
        [
          c.id,
          c.targetName,
          c.kpiKey.toUpperCase(),
          c.triggerReason,
          c.owner,
          c.dueDate,
          CAPA_STATUS_LABEL[c.status],
          c.baselineValue,
          c.targetValue,
          c.verifiedNextCycleValue ?? '',
          c.actionPlan,
        ]
          .map(escapeCsvCell)
          .join(',')
      );
      csv = [header, ...rows].join('\n');
    } else {
      const header = '供应商编号,供应商名称,品类,区域,OTIF(%),DIO(天),OTD(天),PPM,履约成本占比(%),综合得分,等级,配额建议,奖惩金额(元)';
      const rows = scorecards.map((r) =>
        [
          r.supplierId,
          r.supplierName,
          r.category,
          r.region,
          r.otif,
          r.dio,
          r.otd,
          r.ppm,
          r.costRatio,
          r.compositeScore,
          r.grade,
          r.quotaAdvice,
          r.financialAdjustment,
        ]
          .map(escapeCsvCell)
          .join(',')
      );
      csv = [header, ...rows].join('\n');
    }

    downloadBlob(csv, `MetricFlow_${activeCase.code}_${reportType}.csv`, 'text/csv;charset=utf-8;', true);
  };

  const handleDownloadCaseRawCsv = (targetCase: ScmCaseStudy) => {
    const csv = buildRawCaseCsv(targetCase, false);
    downloadBlob(csv, `MetricFlow_${targetCase.code}_原始订单数据.csv`, 'text/csv;charset=utf-8;', true);
  };

  const handleDownloadCaseRawJson = (targetCase: ScmCaseStudy) => {
    const payload = JSON.stringify(
      {
        caseCode: targetCase.code,
        title: targetCase.title,
        industry: targetCase.industry,
        regionFocus: targetCase.regionFocus,
        targets: targetCase.targets,
        defaultWeights: targetCase.defaultWeights,
        monthlyTrend: targetCase.monthlyTrend,
        rawRecords: targetCase.records,
        initialCapas: targetCase.initialCapas,
      },
      null,
      2
    );
    downloadBlob(payload, `MetricFlow_${targetCase.code}_原始数据全集.json`, 'application/json;charset=utf-8;');
  };

  const handleDownloadAllCasesRawCsv = () => {
    const headerRow = buildRawCaseCsv(allCases[0], true).split('\n')[0];
    const allDataRows = allCases.flatMap((c) => buildRawCaseCsv(c, true).split('\n').slice(1));
    downloadBlob(
      [headerRow, ...allDataRows].join('\n'),
      'MetricFlow_六大案例切片全量原始数据.csv',
      'text/csv;charset=utf-8;',
      true
    );
  };

  const handleExportMarkdown = () => {
    downloadBlob(
      markdownContent,
      `MetricFlow_${activeCase.code}_六部分经营评审报告.md`,
      'text/markdown;charset=utf-8;'
    );
  };

  const handlePrintPdf = () => {
    setPreviewMode('formatted');
    setTimeout(() => window.print(), 60);
  };

  const renderPaperReport = (isModal = false) => (
    <div className={isModal ? 'bg-white p-8' : 'bg-white border border-slate-200/80 rounded-lg p-6 lg:p-8 max-w-5xl mx-auto'}>
      {/* 报告抬头 */}
      <div className="border-b border-slate-200 pb-5 flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="text-xs text-[#0F766E] font-medium">
            MetricFlow SCM · 供应链绩效评审正式输出件（{activeCase.code}）
          </div>
          <h1 className="text-xl font-semibold text-slate-900 mt-1">{activeCase.title}</h1>
          <div className="text-xs text-slate-500 mt-1 font-mono-num">
            切片范围：{slicer.period} · {slicer.region} · {slicer.category} · {slicer.supplier} · 口径：
            {slicer.waiverMode === 'net' ? '豁免后净绩效' : '原始毛绩效'}
          </div>
        </div>
        <div className="text-right">
          <div className="text-xs text-slate-400">加权综合健康度</div>
          <div className="text-2xl font-semibold font-mono-num text-[#0F766E]">
            {summary.compositeScore} 分
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5">{getScoreVerdict(summary.compositeScore)}</div>
        </div>
      </div>

      {/* 报告六部分快速目录（仅屏幕端） */}
      {reportType === 'executive' && (
        <div className="no-print py-2.5 border-b border-slate-100 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-slate-500">
          <span className="font-medium text-slate-700">报告章节目录（6 大部分）：</span>
          {[
            ['sec-01', '01 执行摘要'],
            ['sec-02', '02 核心KPI与分项得分'],
            ['sec-03', '03 六月趋势与豁免核验'],
            ['sec-04', '04 区域品类交叉矩阵'],
            ['sec-05', '05 根因下钻与计分卡'],
            ['sec-06', '06 CAPA闭环与决议'],
          ].map(([id, label]) => (
            <a
              key={id}
              href={`#${isModal ? 'modal-' : ''}${id}`}
              className="hover:text-[#0F766E] transition-colors whitespace-nowrap"
            >
              {label}
            </a>
          ))}
        </div>
      )}

      {/* 第 1 部分：执行摘要与评估边界 */}
      <section id={`${isModal ? 'modal-' : ''}sec-01`} className="mt-6 print-break-inside-avoid">
        <h3 className="text-sm font-semibold text-slate-900 mb-2.5">01. 执行摘要与评估边界</h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs border-y border-slate-200 py-3.5">
          <div className="space-y-1.5">
            <div>
              <span className="text-slate-500">行业与枢纽：</span>
              <span className="text-slate-900 font-medium">
                {activeCase.industry} · {activeCase.regionFocus}
              </span>
            </div>
            <div>
              <span className="text-slate-500">核心痛点：</span>
              <span className="text-slate-700">{activeCase.painPoint}</span>
            </div>
            <div>
              <span className="text-slate-500">治理目标：</span>
              <span className="text-[#0F766E] font-medium">{activeCase.objective}</span>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-x-4 gap-y-2 font-mono-num md:border-l md:border-slate-200 md:pl-4">
            <div>
              <div className="text-slate-400 text-[11px]">有效样本订单</div>
              <div className="text-sm font-semibold text-slate-900 mt-0.5">{summary.recordCount} 笔</div>
            </div>
            <div>
              <div className="text-slate-400 text-[11px]">核准豁免单据</div>
              <div className="text-sm font-semibold text-slate-900 mt-0.5">{summary.waivedCount} 笔</div>
            </div>
            <div>
              <div className="text-slate-400 text-[11px]">切片结算 GMV</div>
              <div className="text-sm font-semibold text-slate-900 mt-0.5">{formatCurrencyCNY(summary.totalGmv)}</div>
            </div>
            <div>
              <div className="text-slate-400 text-[11px]">总履约成本</div>
              <div className="text-sm font-semibold text-slate-900 mt-0.5">{formatCurrencyCNY(summary.totalCost)}</div>
            </div>
          </div>
        </div>
      </section>

      {/* 第 2 部分：核心 KPI 达成矩阵与分项代数得分 */}
      <section id={`${isModal ? 'modal-' : ''}sec-02`} className="mt-6 print-break-inside-avoid">
        <div className="flex flex-wrap items-baseline justify-between gap-2 mb-2.5">
          <h3 className="text-sm font-semibold text-slate-900">02. 核心 KPI 达成矩阵与分项代数得分</h3>
          <span className="text-[11px] text-slate-500 font-mono-num">
            原始毛 OTIF：{summary.otifRaw}% · 当前口径 OTIF：{summary.otif}%
          </span>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-5 divide-y sm:divide-y-0 sm:divide-x divide-slate-200 border-y border-slate-200 text-xs">
          <div className="py-3 px-3 first:pl-0">
            <div className="text-slate-500">OTIF 准时足额</div>
            <div className="text-base font-semibold font-mono-num text-slate-900 mt-1">{summary.otif}%</div>
            <div className="text-[11px] text-slate-400 font-mono-num mt-0.5">
              目标 ≥{activeCase.targets.otif}% · 权重 {weights.otif}%
            </div>
            <div className="text-[11px] font-mono-num text-[#0F766E] mt-0.5">得分 {summary.subScores.otif}</div>
          </div>
          <div className="py-3 px-3">
            <div className="text-slate-500">DIO 周转天数</div>
            <div className="text-base font-semibold font-mono-num text-slate-900 mt-1">{summary.dio} 天</div>
            <div className="text-[11px] text-slate-400 font-mono-num mt-0.5">
              目标 ≤{activeCase.targets.dio}天 · 权重 {weights.dio}%
            </div>
            <div className="text-[11px] font-mono-num text-[#0F766E] mt-0.5">得分 {summary.subScores.dio}</div>
          </div>
          <div className="py-3 px-3">
            <div className="text-slate-500">OTD 交付周期</div>
            <div className="text-base font-semibold font-mono-num text-slate-900 mt-1">{summary.otd} 天</div>
            <div className="text-[11px] text-slate-400 font-mono-num mt-0.5">
              目标 ≤{activeCase.targets.otd}天 · 权重 {weights.otd}%
            </div>
            <div className="text-[11px] font-mono-num text-[#0F766E] mt-0.5">得分 {summary.subScores.otd}</div>
          </div>
          <div className="py-3 px-3">
            <div className="text-slate-500">PPM 来料不良</div>
            <div className="text-base font-semibold font-mono-num text-slate-900 mt-1">{summary.ppm}</div>
            <div className="text-[11px] text-slate-400 font-mono-num mt-0.5">
              目标 ≤{activeCase.targets.ppm} · 权重 {weights.ppm}%
            </div>
            <div className="text-[11px] font-mono-num text-[#0F766E] mt-0.5">得分 {summary.subScores.ppm}</div>
          </div>
          <div className="py-3 px-3 last:pr-0">
            <div className="text-slate-500">履约成本占比</div>
            <div className="text-base font-semibold font-mono-num text-slate-900 mt-1">{summary.costRatio}%</div>
            <div className="text-[11px] text-slate-400 font-mono-num mt-0.5">
              目标 ≤{activeCase.targets.costRatio}% · 权重 {weights.costRatio}%
            </div>
            <div className="text-[11px] font-mono-num text-[#0F766E] mt-0.5">得分 {summary.subScores.costRatio}</div>
          </div>
        </div>
      </section>

      {/* 第 3 部分：六个月滚动趋势与豁免口径核验 */}
      {reportType === 'executive' && (
        <section id={`${isModal ? 'modal-' : ''}sec-03`} className="mt-7 print-break-inside-avoid">
          <div className="flex flex-wrap items-baseline justify-between gap-2 mb-2.5">
            <h3 className="text-sm font-semibold text-slate-900">03. 六个月滚动趋势与豁免口径核验</h3>
            {trendFirst && trendLast && (
              <span className="text-[11px] text-slate-500 font-mono-num">
                {trendFirst.period}→{trendLast.period}：净OTIF {trendFirst.otifNet}%→{trendLast.otifNet}% · DIO{' '}
                {trendFirst.dio}→{trendLast.dio}天
              </span>
            )}
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500">
                  <th className="py-2 px-2 font-medium">月度周期</th>
                  <th className="py-2 px-2 font-medium text-right">毛 OTIF</th>
                  <th className="py-2 px-2 font-medium text-right">净 OTIF</th>
                  <th className="py-2 px-2 font-medium text-right">毛/净差值</th>
                  <th className="py-2 px-2 font-medium text-right">DIO (天)</th>
                  <th className="py-2 px-2 font-medium text-right">OTD (天)</th>
                  <th className="py-2 px-2 font-medium text-right">来料 PPM</th>
                  <th className="py-2 px-2 font-medium text-right">履约成本占比</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {activeCase.monthlyTrend.map((pt) => (
                  <tr key={pt.period}>
                    <td className="py-2 px-2 font-mono-num font-medium text-slate-900">{pt.period}</td>
                    <td className="py-2 px-2 text-right font-mono-num text-slate-600">{pt.otifRaw}%</td>
                    <td className="py-2 px-2 text-right font-mono-num font-semibold text-[#0F766E]">{pt.otifNet}%</td>
                    <td className="py-2 px-2 text-right font-mono-num text-slate-500">
                      +{(pt.otifNet - pt.otifRaw).toFixed(1)}%
                    </td>
                    <td className="py-2 px-2 text-right font-mono-num">{pt.dio}</td>
                    <td className="py-2 px-2 text-right font-mono-num">{pt.otd}</td>
                    <td className="py-2 px-2 text-right font-mono-num">{pt.ppm}</td>
                    <td className="py-2 px-2 text-right font-mono-num">{pt.costRatio}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {waiverRecords.length > 0 && (
            <div className="mt-3 pt-2.5 border-t border-slate-100 text-xs text-slate-600 space-y-1">
              <div className="font-medium text-slate-800">
                豁免单据口径核验明细（共 {waiverRecords.length} 条非责任延误申报）：
              </div>
              {waiverRecords.map((wr) => (
                <div key={wr.id} className="font-mono-num text-[11px] text-slate-600">
                  · {wr.period} · {wr.supplierName}（{wr.route}）：
                  {wr.waiverStatus === 'approved' ? '已核准豁免' : '待审待核'} {wr.waiverDays ?? 0} 天 —{' '}
                  {wr.waiverReason ?? wr.rootCauseTag}
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* 第 4 部分：区域 × 品类交叉切片健康度矩阵 */}
      {reportType === 'executive' && (
        <section id={`${isModal ? 'modal-' : ''}sec-04`} className="mt-7 print-break-inside-avoid">
          <h3 className="text-sm font-semibold text-slate-900 mb-2.5">04. 区域 × 品类交叉切片健康度矩阵</h3>
          {heatmap.cells.length === 0 ? (
            <div className="text-xs text-slate-500 py-3 border-y border-slate-100">
              当前切片条件下暂无交叉维度订单记录，请调整顶部切片器。
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-500">
                    <th className="py-2 px-2 font-medium">枢纽区域</th>
                    <th className="py-2 px-2 font-medium">物料品类</th>
                    <th className="py-2 px-2 font-medium text-right">样本数</th>
                    <th className="py-2 px-2 font-medium text-right">OTIF</th>
                    <th className="py-2 px-2 font-medium text-right">DIO</th>
                    <th className="py-2 px-2 font-medium text-right">OTD</th>
                    <th className="py-2 px-2 font-medium text-right">成本占比</th>
                    <th className="py-2 px-2 font-medium text-right">交叉健康分</th>
                    <th className="py-2 px-2 font-medium text-right">评级提示</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {heatmap.cells.map((cell) => (
                    <tr key={`${cell.region}-${cell.category}`}>
                      <td className="py-2 px-2 font-medium text-slate-900">{cell.region}</td>
                      <td className="py-2 px-2 text-slate-700">{cell.category}</td>
                      <td className="py-2 px-2 text-right font-mono-num">{cell.count}</td>
                      <td className="py-2 px-2 text-right font-mono-num">{cell.otif}%</td>
                      <td className="py-2 px-2 text-right font-mono-num">{cell.dio}天</td>
                      <td className="py-2 px-2 text-right font-mono-num">{cell.otd}天</td>
                      <td className="py-2 px-2 text-right font-mono-num">{cell.costRatio}%</td>
                      <td className="py-2 px-2 text-right font-mono-num font-semibold text-slate-900">
                        {cell.compositeScore}
                      </td>
                      <td
                        className={`py-2 px-2 text-right font-medium ${
                          cell.compositeScore >= 85
                            ? 'text-[#0F766E]'
                            : cell.compositeScore >= 75
                            ? 'text-[#B45309]'
                            : 'text-[#B91C1C]'
                        }`}
                      >
                        {cell.compositeScore >= 85 ? '健康达标' : cell.compositeScore >= 75 ? '预警关注' : '重点改善'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {/* 第 5 部分：异常根因下钻与供应商计分卡对账 */}
      {(reportType === 'executive' || reportType === 'scorecard') && (
        <section id={`${isModal ? 'modal-' : ''}sec-05`} className="mt-7 print-break-inside-avoid">
          <h3 className="text-sm font-semibold text-slate-900 mb-2.5">
            05. 异常根因下钻与供应商计分卡对账
          </h3>

          {reportType === 'executive' && topContributors.length > 0 && (
            <div className="mb-4 pb-3 border-b border-slate-200 text-xs">
              <div className="text-slate-600 mb-2">
                短板指标定位：<span className="font-semibold text-slate-900">{KPI_NAME_LABEL[weakestKpi]}</span>
                （当前单项得分 <span className="font-mono-num font-semibold">{summary.subScores[weakestKpi]} 分</span>），按供应商贡献度拆解如下：
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-x-6 gap-y-2">
                {topContributors.map((c) => (
                  <div key={c.key} className="flex items-start justify-between gap-3 py-1">
                    <div>
                      <span className="font-medium text-slate-900">{c.label}</span>
                      <span className="text-slate-400"> · {c.primaryTag}</span>
                    </div>
                    <span className="font-mono-num text-[#B45309] shrink-0">
                      拖累 {c.gapContributionPct}%（实绩 {c.metricValue}）
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500">
                  <th className="py-2 px-2 font-medium">供应商</th>
                  <th className="py-2 px-2 font-medium text-right">OTIF</th>
                  <th className="py-2 px-2 font-medium text-right">DIO</th>
                  <th className="py-2 px-2 font-medium text-right">OTD</th>
                  <th className="py-2 px-2 font-medium text-right">PPM</th>
                  <th className="py-2 px-2 font-medium text-right">成本占比</th>
                  <th className="py-2 px-2 font-medium text-right">综合分</th>
                  <th className="py-2 px-2 font-medium text-center">分级</th>
                  <th className="py-2 px-2 font-medium">配额建议</th>
                  <th className="py-2 px-2 font-medium text-right">奖惩对账</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {scorecards.map((r) => (
                  <tr key={r.supplierId}>
                    <td className="py-2 px-2 font-medium text-slate-900">{r.supplierName}</td>
                    <td className="py-2 px-2 text-right font-mono-num">{r.otif}%</td>
                    <td className="py-2 px-2 text-right font-mono-num">{r.dio}天</td>
                    <td className="py-2 px-2 text-right font-mono-num">{r.otd}天</td>
                    <td className="py-2 px-2 text-right font-mono-num">{r.ppm}</td>
                    <td className="py-2 px-2 text-right font-mono-num">{r.costRatio}%</td>
                    <td className="py-2 px-2 text-right font-mono-num font-semibold">{r.compositeScore}</td>
                    <td className="py-2 px-2 text-center font-semibold">{r.grade}级</td>
                    <td className="py-2 px-2 text-slate-700">{r.quotaAdvice}</td>
                    <td className="py-2 px-2 text-right font-mono-num">{formatCurrencyCNY(r.financialAdjustment)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* 第 6 部分：CAPA 改善闭环台账与下周期行动决议 */}
      {(reportType === 'executive' || reportType === 'capa') && (
        <section id={`${isModal ? 'modal-' : ''}sec-06`} className="mt-7 print-break-inside-avoid">
          <h3 className="text-sm font-semibold text-slate-900 mb-2.5">
            06. CAPA 改善闭环台账与下周期行动决议
          </h3>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500">
                  <th className="py-2 px-2 font-medium">编号</th>
                  <th className="py-2 px-2 font-medium">责任主体</th>
                  <th className="py-2 px-2 font-medium">指标</th>
                  <th className="py-2 px-2 font-medium">状态</th>
                  <th className="py-2 px-2 font-medium">责任人 / 期限</th>
                  <th className="py-2 px-2 font-medium">整改措施</th>
                  <th className="py-2 px-2 font-medium text-right">基线 / 目标 / 核验</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {caseCapas.map((c) => (
                  <tr key={c.id}>
                    <td className="py-2 px-2 font-mono-num text-slate-600">{c.id}</td>
                    <td className="py-2 px-2 font-medium text-slate-900">{c.targetName}</td>
                    <td className="py-2 px-2 font-mono-num">{c.kpiKey.toUpperCase()}</td>
                    <td className="py-2 px-2 text-slate-700">{CAPA_STATUS_LABEL[c.status]}</td>
                    <td className="py-2 px-2 text-slate-600">
                      {c.owner} · {c.dueDate}
                    </td>
                    <td className="py-2 px-2 text-slate-700">{c.actionPlan}</td>
                    <td className="py-2 px-2 text-right font-mono-num">
                      {c.baselineValue} → {c.targetValue}
                      {c.verifiedNextCycleValue !== undefined ? ` (实绩 ${c.verifiedNextCycleValue})` : ''}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="mt-4 pt-3 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-600">
            <div>
              下周期经营治理决议：当前待闭环 CAPA 共{' '}
              <span className="font-mono-num font-semibold text-slate-900">{openCapas.length}</span> 项
              {openCapas.length > 0
                ? `，由「${openCapas[0].targetName}」领衔跟进 ${openCapas[0].kpiKey.toUpperCase()} 指标复核。`
                : '，所有已派发改善项均已验证闭环，维持下月常态抽检。'}
            </div>
            <div className="font-mono-num text-[11px] text-slate-400">
              MetricFlow SCM · 签审基准日期 2026-12-05
            </div>
          </div>
        </section>
      )}
    </div>
  );

  return (
    <div className="space-y-5">
      {/* 导出控制栏 */}
      <div className="no-print bg-white border border-slate-200/80 rounded-lg p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-base font-semibold text-slate-900">计分卡与经营评审报告导出中心</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            支持六大案例切片原始数据按案例下载、6 部分完整评审报告在线/全屏预览及 CSV / Markdown / PDF 导出
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 bg-slate-100 p-0.5 rounded-md">
            {(
              [
                { id: 'executive', label: '六部分完整报告' },
                { id: 'scorecard', label: '供应商计分卡' },
                { id: 'capa', label: 'CAPA 跟踪台账' },
              ] as const
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setReportType(t.id)}
                className={`px-2.5 py-1 text-xs font-medium rounded transition-colors cursor-pointer whitespace-nowrap ${
                  reportType === t.id ? 'bg-white text-[#0F766E] shadow-xs' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 border border-slate-200 rounded-md hover:bg-slate-50 cursor-pointer whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            <span>导出计分卡/台账 CSV</span>
          </button>

          <button
            type="button"
            onClick={handleExportMarkdown}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 border border-slate-200 rounded-md hover:bg-slate-50 cursor-pointer whitespace-nowrap"
          >
            <FileText className="w-3.5 h-3.5" />
            <span>导出 6 部分 Markdown</span>
          </button>

          <button
            type="button"
            onClick={handlePrintPdf}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-white bg-[#0F766E] hover:bg-[#0D655E] rounded-md cursor-pointer whitespace-nowrap"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>打印 / 导出 PDF</span>
          </button>
        </div>
      </div>

      {/* 六大案例切片原始数据下载区 */}
      <div className="no-print bg-white border border-slate-200/80 rounded-lg p-5">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-3.5 border-b border-slate-200/80">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">
              六大案例切片 · 原始数据下载与对应报告切换
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              每个案例均提供独立订单流水 CSV（含 UTF-8 BOM）与完整 JSON 数据下载，点击切换即可实时预览该案例的 6 部分经营评审报告
            </p>
          </div>
          <button
            type="button"
            onClick={handleDownloadAllCasesRawCsv}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#0F766E] border border-[#0F766E]/40 rounded-md hover:bg-[#0F766E]/5 cursor-pointer whitespace-nowrap shrink-0"
          >
            <Database className="w-3.5 h-3.5" />
            <span>下载全部六案例原始流水 CSV</span>
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-x-6 gap-y-0 divide-y md:divide-y-0">
          {allCases.map((c) => {
            const isActive = c.id === activeCase.id;
            return (
              <div
                key={c.id}
                className="py-4 border-b border-slate-100 flex flex-col justify-between gap-2.5"
              >
                <div>
                  <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500 font-mono-num">
                    <span>
                      {c.code} · {c.industry} · {c.records.length} 条流水
                    </span>
                    {isActive && (
                      <span className="inline-flex items-center gap-1 text-[#0F766E] font-medium">
                        <Check className="w-3 h-3" />
                        当前预览中
                      </span>
                    )}
                  </div>
                  <div className="text-xs font-semibold text-slate-900 mt-1">{c.title}</div>
                </div>

                <div className="flex flex-wrap items-center gap-2 pt-0.5">
                  <button
                    type="button"
                    onClick={() => handleDownloadCaseRawCsv(c)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-slate-700 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded cursor-pointer whitespace-nowrap"
                  >
                    <Download className="w-3 h-3" />
                    <span>原始 CSV</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDownloadCaseRawJson(c)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-slate-700 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded cursor-pointer whitespace-nowrap"
                  >
                    <FileCode2 className="w-3 h-3" />
                    <span>原始 JSON</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onSelectCase(c.id)}
                    className={`px-2.5 py-1 text-[11px] font-medium rounded border cursor-pointer whitespace-nowrap transition-colors ${
                      isActive
                        ? 'bg-[#0F766E] text-white border-[#0F766E]'
                        : 'text-[#0F766E] border-[#0F766E]/35 hover:bg-[#0F766E]/5'
                    }`}
                  >
                    {isActive ? '正在预览报告' : '预览该案例报告'}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* 报告预览模式切换栏 */}
      <div className="no-print max-w-5xl mx-auto flex flex-wrap items-center justify-between gap-3 px-1">
        <div className="text-xs text-slate-500">
          报告实时预览（共 <span className="font-mono-num font-semibold text-slate-800">6</span> 个核心部分 · 对应{' '}
          <span className="font-medium text-slate-800">{activeCase.code}</span>）
        </div>
        <div className="flex items-center gap-2">
          <div className="flex items-center gap-1 bg-slate-200/70 p-0.5 rounded-md">
            <button
              type="button"
              onClick={() => setPreviewMode('formatted')}
              className={`px-2.5 py-1 text-xs font-medium rounded transition-colors cursor-pointer whitespace-nowrap ${
                previewMode === 'formatted' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              排版预览
            </button>
            <button
              type="button"
              onClick={() => setPreviewMode('markdown')}
              className={`px-2.5 py-1 text-xs font-medium rounded transition-colors cursor-pointer whitespace-nowrap ${
                previewMode === 'markdown' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Markdown 预览
            </button>
          </div>
          <button
            type="button"
            onClick={() => setFullscreenOpen(true)}
            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50 cursor-pointer whitespace-nowrap"
          >
            <Maximize2 className="w-3.5 h-3.5" />
            <span>全屏阅读预览</span>
          </button>
        </div>
      </div>

      {/* 预览内容区 */}
      {previewMode === 'formatted' ? (
        renderPaperReport(false)
      ) : (
        <div className="no-print bg-white border border-slate-200/80 rounded-lg p-6 max-w-5xl mx-auto">
          <div className="flex items-center justify-between pb-3 mb-3 border-b border-slate-200">
            <span className="text-xs font-semibold text-slate-900">
              Markdown 报告源码预览（{activeCase.code} · 6 部分完整结构）
            </span>
            <button
              type="button"
              onClick={handleExportMarkdown}
              className="text-xs font-medium text-[#0F766E] hover:underline cursor-pointer"
            >
              下载 .md 文件
            </button>
          </div>
          <pre className="text-xs font-mono-num text-slate-700 bg-slate-50 border border-slate-200/80 rounded-md p-4 overflow-x-auto whitespace-pre-wrap leading-relaxed max-h-[620px] overflow-y-auto">
            {markdownContent}
          </pre>
        </div>
      )}

      {/* 全屏预览模态框 */}
      {fullscreenOpen && (
        <div
          className="no-print fixed inset-0 z-50 bg-slate-900/45 flex items-center justify-center p-4 md:p-6"
          role="dialog"
          aria-modal="true"
          aria-label="经营评审报告全屏预览"
        >
          <div className="bg-white border border-slate-200 rounded-lg w-full max-w-5xl max-h-[90vh] flex flex-col shadow-xl overflow-hidden">
            <div className="px-5 py-3 border-b border-slate-200 flex items-center justify-between gap-4 bg-slate-50 shrink-0">
              <div className="text-xs font-semibold text-slate-900">
                全屏报告预览 · {activeCase.code} {activeCase.title}
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleExportMarkdown}
                  className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded hover:bg-slate-50 cursor-pointer"
                >
                  <FileText className="w-3.5 h-3.5" />
                  <span>导出 Markdown</span>
                </button>
                <button
                  type="button"
                  onClick={handlePrintPdf}
                  className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-white bg-[#0F766E] hover:bg-[#0D655E] rounded cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>打印 / PDF</span>
                </button>
                <button
                  type="button"
                  onClick={() => setFullscreenOpen(false)}
                  className="p-1 text-slate-400 hover:text-slate-800 cursor-pointer"
                  aria-label="关闭全屏预览"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
            <div className="flex-1 overflow-y-auto">{renderPaperReport(true)}</div>
          </div>
        </div>
      )}
    </div>
  );
}
