import { useState } from 'react';
import { CheckCircle2, Database, FileSpreadsheet, Upload, XCircle } from 'lucide-react';
import { UNIFIED_CALIBER_RULES } from '../data/cases';
import type { ScmRecord, WaiverStatus } from '../types/scm';

interface CaliberViewProps {
  records: ScmRecord[];
  onUpdateWaiver: (recordId: string, status: WaiverStatus, reason?: string) => void;
  onImportCsvRecords: (newRecords: ScmRecord[]) => void;
}

export function CaliberView({
  records,
  onUpdateWaiver,
  onImportCsvRecords,
}: CaliberViewProps) {
  const [selectedRuleKey, setSelectedRuleKey] = useState(UNIFIED_CALIBER_RULES[0].kpiKey);
  const [waiverFilter, setWaiverFilter] = useState<'all' | 'pending' | 'approved' | 'late_no_waiver'>('all');
  const [csvText, setCsvText] = useState('');
  const [importFeedback, setImportFeedback] = useState<string | null>(null);
  const [showApiModal, setShowApiModal] = useState(false);

  const activeRule = UNIFIED_CALIBER_RULES.find((r) => r.kpiKey === selectedRuleKey) ?? UNIFIED_CALIBER_RULES[0];

  const waiverCandidates = records.filter((r) => {
    if (waiverFilter === 'pending') return r.waiverStatus === 'pending';
    if (waiverFilter === 'approved') return r.waiverStatus === 'approved';
    if (waiverFilter === 'late_no_waiver') return (!r.onTimeRaw || !r.inFull) && r.waiverStatus === 'none';
    return r.waiverStatus !== 'none' || !r.onTimeRaw || !r.inFull;
  });

  const handleDownloadTemplate = () => {
    const header =
      'period,region,category,supplierName,route,sku,orderQty,deliveredQty,onTimeRaw,inFull,otdDays,targetOtdDays,defectPpm,inventoryDaysDio,fulfillmentCost,gmvRevenue,rootCauseTag';
    const sample =
      '2026-11,华东枢纽,精密电子,锐思传感科技,苏州-上海港-汉堡,SNS-MEMS-882,1800,1800,true,true,9.8,11.0,210,33.5,89000,1360000,新增产线稳定交付';
    const blob = new Blob(['\uFEFF' + header + '\n' + sample], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'metricflow_scm_import_template.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleParseCsv = () => {
    const lines = csvText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    if (lines.length === 0) {
      setImportFeedback('请先粘贴 CSV 数据行或上传文件。');
      return;
    }
    const dataLines = lines[0].startsWith('period,') ? lines.slice(1) : lines;
    const parsed: ScmRecord[] = [];
    for (let i = 0; i < dataLines.length; i++) {
      const cols = dataLines[i].split(',').map((c) => c.trim());
      if (cols.length < 16) continue;
      parsed.push({
        id: `csv-${Date.now()}-${i}`,
        period: cols[0] || '2026-11',
        region: cols[1] || '华东枢纽',
        category: cols[2] || '精密电子',
        supplierId: `SUP-IMP-${i + 1}`,
        supplierName: cols[3] || '导入供应商',
        route: cols[4] || '默认干线',
        sku: cols[5] || 'SKU-NEW',
        orderQty: Number(cols[6]) || 1000,
        deliveredQty: Number(cols[7]) || 1000,
        onTimeRaw: cols[8]?.toLowerCase() === 'true',
        inFull: cols[9]?.toLowerCase() === 'true',
        otdDays: Number(cols[10]) || 10,
        targetOtdDays: Number(cols[11]) || 10,
        defectPpm: Number(cols[12]) || 200,
        inventoryDaysDio: Number(cols[13]) || 30,
        fulfillmentCost: Number(cols[14]) || 50000,
        gmvRevenue: Number(cols[15]) || 1000000,
        rootCauseTag: cols[16] || 'CSV 批量导入数据',
        waiverStatus: 'none',
      });
    }

    if (parsed.length === 0) {
      setImportFeedback('未识别到合法数据行，请核对是否符合 17 列 CSV 模板格式。');
      return;
    }
    onImportCsvRecords(parsed);
    setCsvText('');
    setImportFeedback(`成功解析并接入 ${parsed.length} 条履约明细记录，驾驶舱与计分卡已实时重算。`);
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setCsvText(reader.result);
      }
    };
    reader.readAsText(file);
  };

  return (
    <div className="space-y-5">
      {/* 口径规则引擎 */}
      <div className="bg-white border border-slate-200/80 rounded-lg p-5">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">统一指标口径中心与规则引擎</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              消除财务、计划、物流与采购四方口径分歧，固化分子、分母、统计节点与剔除标准
            </p>
          </div>
          <div className="flex items-center gap-1 bg-slate-100 p-0.5 rounded-md">
            {UNIFIED_CALIBER_RULES.map((rule) => (
              <button
                key={rule.kpiKey}
                type="button"
                onClick={() => setSelectedRuleKey(rule.kpiKey)}
                className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  selectedRuleKey === rule.kpiKey
                    ? 'bg-white text-[#0F766E] shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {rule.kpiKey === 'costRatio' ? '履约成本占比' : rule.kpiKey.toUpperCase()}
              </button>
            ))}
          </div>
        </div>

        <div className="border border-slate-200/80 rounded-md p-4 bg-slate-50/50">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-200/80">
            <div className="flex items-center gap-2">
              <h3 className="text-sm font-semibold text-slate-900">{activeRule.kpiName}</h3>
              <span className="text-xs text-slate-500">
                · 方向：{activeRule.direction === 'higher_better' ? '越高越优' : '越低越优'} · 单位：{activeRule.unit}
              </span>
            </div>
            <span className="text-xs text-slate-500">归口责任部门：{activeRule.ownerDept}</span>
          </div>

          <div className="mt-3 px-3 py-2 bg-white border border-slate-200/80 rounded font-mono-num text-xs text-[#0F766E]">
            {activeRule.formulaLatexText}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mt-4 text-xs">
            <div>
              <div className="text-slate-400 mb-1">分子定义（Numerator）</div>
              <div className="text-slate-800 leading-relaxed">{activeRule.numeratorDef}</div>
            </div>
            <div>
              <div className="text-slate-400 mb-1">分母定义（Denominator）</div>
              <div className="text-slate-800 leading-relaxed">{activeRule.denominatorDef}</div>
            </div>
            <div>
              <div className="text-slate-400 mb-1">权威统计节点（Cutoff Node）</div>
              <div className="text-slate-800 leading-relaxed">{activeRule.statNode}</div>
            </div>
            <div>
              <div className="text-slate-400 mb-1">异常剔除与豁免准则（Exclusions）</div>
              <div className="text-slate-800 leading-relaxed">{activeRule.exclusionRule}</div>
            </div>
          </div>

          <div className="mt-4 pt-3 border-t border-slate-200/80 flex flex-wrap items-center gap-6 text-xs text-slate-500">
            <span>数据源：{activeRule.dataSource}</span>
            <span>同步频率：{activeRule.syncCycle}</span>
          </div>
        </div>
      </div>

      {/* 非责任延误豁免审批台 */}
      <div className="bg-white border border-slate-200/80 rounded-lg p-5">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">非责任延误豁免审批流</h3>
            <p className="text-xs text-slate-500 mt-0.5">
              审批通过的不可抗力延误单据将在“净绩效（含豁免）”口径下自动剥离，避免误伤供应商得分
            </p>
          </div>
          <div className="flex items-center gap-1 bg-slate-100 p-0.5 rounded-md">
            {(
              [
                { id: 'all', label: '全部异常/豁免单' },
                { id: 'pending', label: '待审批' },
                { id: 'approved', label: '已核准豁免' },
                { id: 'late_no_waiver', label: '未申请豁免延误' },
              ] as const
            ).map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setWaiverFilter(f.id)}
                className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  waiverFilter === f.id ? 'bg-white text-[#0F766E] shadow-xs' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-200 text-slate-500">
                <th className="py-2.5 px-3 font-medium">周期 / 主体</th>
                <th className="py-2.5 px-3 font-medium">线路与 SKU</th>
                <th className="py-2.5 px-3 font-medium text-right">实际/目标 OTD</th>
                <th className="py-2.5 px-3 font-medium">异常原因与佐证</th>
                <th className="py-2.5 px-3 font-medium">豁免状态</th>
                <th className="py-2.5 px-3 font-medium text-right">审批操作</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {waiverCandidates.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-slate-400">
                    当前筛选状态下无异常或待豁免单据。
                  </td>
                </tr>
              ) : (
                waiverCandidates.map((r) => (
                  <tr key={r.id} className="hover:bg-slate-50/70">
                    <td className="py-2.5 px-3">
                      <div className="font-medium text-slate-900">{r.supplierName}</div>
                      <div className="text-slate-400 font-mono-num">{r.period} · {r.region}</div>
                    </td>
                    <td className="py-2.5 px-3">
                      <div className="text-slate-800">{r.route}</div>
                      <div className="text-slate-400 font-mono-num">{r.sku}</div>
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono-num">
                      <span className="text-[#B91C1C] font-medium">{r.otdDays}天</span>
                      <span className="text-slate-400"> / {r.targetOtdDays}天</span>
                    </td>
                    <td className="py-2.5 px-3 max-w-xs">
                      <div className="text-slate-800">{r.waiverReason || r.rootCauseTag}</div>
                    </td>
                    <td className="py-2.5 px-3">
                      {r.waiverStatus === 'approved' && (
                        <span className="text-[#15803D] font-medium">已核准豁免（-{r.waiverDays ?? 2}天）</span>
                      )}
                      {r.waiverStatus === 'pending' && (
                        <span className="text-[#B45309] font-medium">待复核审批</span>
                      )}
                      {r.waiverStatus === 'rejected' && (
                        <span className="text-[#B91C1C] font-medium">已驳回（计入责任）</span>
                      )}
                      {r.waiverStatus === 'none' && (
                        <span className="text-slate-500">责任延误 / 未豁免</span>
                      )}
                    </td>
                    <td className="py-2.5 px-3 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        {r.waiverStatus !== 'approved' && (
                          <button
                            type="button"
                            onClick={() =>
                              onUpdateWaiver(
                                r.id,
                                'approved',
                                r.waiverReason || `核准不可抗力豁免：${r.rootCauseTag}`
                              )
                            }
                            className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-[#0F766E] border border-[#0F766E]/40 rounded hover:bg-[#0F766E]/5 cursor-pointer whitespace-nowrap"
                          >
                            <CheckCircle2 className="w-3 h-3" />
                            核准豁免
                          </button>
                        )}
                        {r.waiverStatus !== 'rejected' && r.waiverStatus !== 'none' && (
                          <button
                            type="button"
                            onClick={() => onUpdateWaiver(r.id, 'rejected')}
                            className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-[#B91C1C] border border-rose-200 rounded hover:bg-rose-50 cursor-pointer whitespace-nowrap"
                          >
                            <XCircle className="w-3 h-3" />
                            驳回
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* 数据接入（CSV 导入 & API 接入规范） */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-7 bg-white border border-slate-200/80 rounded-lg p-5">
          <div className="flex items-center justify-between gap-2 mb-3">
            <div className="flex items-center gap-2">
              <FileSpreadsheet className="w-4 h-4 text-[#0F766E]" />
              <h3 className="text-sm font-semibold text-slate-900">CSV / Excel 批量流水接入</h3>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleDownloadTemplate}
                className="px-2.5 py-1 text-xs text-slate-700 border border-slate-200 rounded hover:bg-slate-50 cursor-pointer"
              >
                下载标准 CSV 模板
              </button>
              <label className="px-2.5 py-1 text-xs text-[#0F766E] border border-[#0F766E]/40 rounded hover:bg-[#0F766E]/5 cursor-pointer flex items-center gap-1">
                <Upload className="w-3 h-3" />
                <span>选择本地文件</span>
                <input type="file" accept=".csv,.txt" onChange={handleFileUpload} className="hidden" />
              </label>
            </div>
          </div>

          <textarea
            value={csvText}
            onChange={(e) => setCsvText(e.target.value)}
            rows={4}
            placeholder="粘贴 CSV 数据行（可直接点击“下载标准 CSV 模板”参考 17 列结构，导入后立即注入当前案例参与全站重算）"
            className="w-full text-xs font-mono-num bg-slate-50 border border-slate-200 rounded-md p-3 focus:outline-none focus:border-[#0F766E]"
          />

          <div className="mt-3 flex items-center justify-between gap-3">
            <span className="text-xs text-slate-500">
              {importFeedback || '支持增量追加至当前案例流水账本'}
            </span>
            <button
              type="button"
              onClick={handleParseCsv}
              className="px-3.5 py-1.5 text-xs font-medium text-white bg-[#0F766E] hover:bg-[#0D655E] rounded-md cursor-pointer whitespace-nowrap"
            >
              解析并接入核算引擎
            </button>
          </div>
        </div>

        <div className="lg:col-span-5 bg-white border border-slate-200/80 rounded-lg p-5 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between gap-2 mb-3">
              <div className="flex items-center gap-2">
                <Database className="w-4 h-4 text-[#0F766E]" />
                <h3 className="text-sm font-semibold text-slate-900">ERP / WMS / TMS 标准 Webhook 接入</h3>
              </div>
              <button
                type="button"
                onClick={() => setShowApiModal(!showApiModal)}
                className="text-xs text-[#0F766E] hover:underline cursor-pointer"
              >
                {showApiModal ? '收起报文示例' : '查看 Payload 契约'}
              </button>
            </div>
            <p className="text-xs text-slate-600 leading-relaxed">
              通过统一字段映射规范对接 SAP、Oracle WMS 与承运商 TMS 回单流，接入层自动完成时间戳时区对齐与异常幂等去重。
            </p>
            <pre className="mt-3 p-3 bg-slate-900 text-slate-100 rounded-md text-[11px] font-mono-num overflow-x-auto">
{`POST /api/v1/scm/ingest/deliveries
{
  "orderLineId": "PO-202611-8821",
  "promisedAt": "2026-11-18T18:00:00+08:00",
  "grnPostedAt": "2026-11-18T14:20:00+08:00",
  "orderedQty": 2400, "goodQty": 2400,
  "iqcDefectQty": 0, "fulfillmentCostCny": 82400
}`}
            </pre>
            {showApiModal && (
              <div className="mt-2.5 text-xs text-slate-500">
                字段校验规则：必须包含 GRN 上架时间与 ePOD 电子回单哈希，缺省将自动拦截进入“待治理队列”。
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
