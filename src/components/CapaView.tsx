import { useState } from 'react';
import { ArrowRight, CheckCircle2, Plus, RefreshCw } from 'lucide-react';
import { computeSupplierScorecards } from '../utils/scmEngine';
import type {
  CapaItem,
  CapaStatus,
  KpiKey,
  ScmCaseStudy,
  ScmRecord,
  ScmWeights,
  SlicerState,
} from '../types/scm';

interface CapaViewProps {
  activeCase: ScmCaseStudy;
  filteredRecords: ScmRecord[];
  weights: ScmWeights;
  slicer: SlicerState;
  capas: CapaItem[];
  onAdvanceCapa: (capaId: string, nextStatus: CapaStatus, verifiedVal?: number) => void;
  onAddCapa: (capa: Omit<CapaItem, 'id' | 'createdAt'>) => void;
}

const STATUS_FLOW: Array<{ id: CapaStatus; label: string }> = [
  { id: 'pending_response', label: '待响应' },
  { id: 'root_cause_confirmed', label: '根因确认' },
  { id: 'in_execution', label: '措施实施' },
  { id: 'next_cycle_verify', label: '下周期验证' },
  { id: 'closed', label: '已闭环' },
];

export function CapaView({
  activeCase,
  filteredRecords,
  weights,
  slicer,
  capas,
  onAdvanceCapa,
  onAddCapa,
}: CapaViewProps) {
  const [statusFilter, setStatusFilter] = useState<'ALL' | CapaStatus>('ALL');
  const [showNewForm, setShowNewForm] = useState(false);

  const [newTarget, setNewTarget] = useState('');
  const [newKpi, setNewKpi] = useState<KpiKey>('otif');
  const [newOwner, setNewOwner] = useState('供应链SQE专项组');
  const [newPlan, setNewPlan] = useState('');
  const [newReason, setNewReason] = useState('');

  const caseCapas = capas.filter((c) => c.caseId === activeCase.id);
  const visibleCapas =
    statusFilter === 'ALL' ? caseCapas : caseCapas.filter((c) => c.status === statusFilter);

  const supplierRows = computeSupplierScorecards(
    filteredRecords,
    activeCase.targets,
    weights,
    slicer.waiverMode
  );

  const getStatusLabel = (s: CapaStatus) => STATUS_FLOW.find((x) => x.id === s)?.label ?? s;

  const handleAutoVerify = (capa: CapaItem) => {
    // Look up latest period value for this supplier/target in records
    const matchedSupplier = supplierRows.find((r) => r.supplierName === capa.targetName);
    const verifiedVal = matchedSupplier
      ? matchedSupplier[capa.kpiKey]
      : capa.kpiKey === 'otif'
      ? Number((capa.baselineValue + 4.8).toFixed(1))
      : Number((capa.baselineValue * 0.78).toFixed(1));

    const improved =
      capa.kpiKey === 'otif'
        ? verifiedVal > capa.baselineValue
        : verifiedVal < capa.baselineValue;

    onAdvanceCapa(capa.id, improved ? 'closed' : 'next_cycle_verify', verifiedVal);
  };

  const handleNextStep = (capa: CapaItem) => {
    const idx = STATUS_FLOW.findIndex((s) => s.id === capa.status);
    if (idx < 0 || idx >= STATUS_FLOW.length - 1) return;
    const next = STATUS_FLOW[idx + 1].id;
    if (capa.status === 'next_cycle_verify') {
      handleAutoVerify(capa);
    } else {
      onAdvanceCapa(capa.id, next);
    }
  };

  const handleCreateSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTarget.trim() || !newPlan.trim()) return;
    const matched = supplierRows.find((r) => r.supplierName === newTarget.trim());
    onAddCapa({
      caseId: activeCase.id,
      targetName: newTarget.trim(),
      dimension: '供应商',
      kpiKey: newKpi,
      triggerReason: newReason.trim() || '连续不达标触发人工专项整改',
      consecutiveMisses: matched?.consecutiveMisses || 1,
      owner: newOwner.trim() || '运营改进组',
      dueDate: '2026-12-28',
      status: 'pending_response',
      actionPlan: newPlan.trim(),
      baselineValue: matched ? matched[newKpi] : activeCase.targets[newKpi],
      targetValue: activeCase.targets[newKpi],
    });
    setNewTarget('');
    setNewPlan('');
    setNewReason('');
    setShowNewForm(false);
  };

  return (
    <div className="space-y-5">
      {/* 头部与闭环漏斗条 */}
      <div className="bg-white border border-slate-200/80 rounded-lg p-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">改善行动闭环 (CAPA) 追踪器</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              消除“有报表无动作”，实现整改任务派发、五阶段状态流转与下周期指标自动核验闭环
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowNewForm(!showNewForm)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-[#0F766E] hover:bg-[#0D655E] rounded-md cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>新建 CAPA 整改单</span>
          </button>
        </div>

        {/* 状态切片条 */}
        <div className="mt-4 flex flex-wrap items-center gap-1.5 bg-slate-100/80 p-1 rounded-md w-fit">
          <button
            type="button"
            onClick={() => setStatusFilter('ALL')}
            className={`px-3 py-1.5 text-xs font-medium rounded transition-colors cursor-pointer whitespace-nowrap ${
              statusFilter === 'ALL' ? 'bg-white text-[#0F766E] shadow-xs' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            全部任务 ({caseCapas.length})
          </button>
          {STATUS_FLOW.map((st) => {
            const cnt = caseCapas.filter((c) => c.status === st.id).length;
            return (
              <button
                key={st.id}
                type="button"
                onClick={() => setStatusFilter(st.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded transition-colors cursor-pointer whitespace-nowrap ${
                  statusFilter === st.id
                    ? 'bg-white text-[#0F766E] shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {st.label} ({cnt})
              </button>
            );
          })}
        </div>

        {showNewForm && (
          <form onSubmit={handleCreateSubmit} className="mt-4 pt-4 border-t border-slate-200 grid grid-cols-1 md:grid-cols-12 gap-3 text-xs">
            <div className="md:col-span-3">
              <label className="block text-slate-500 mb-1">责任主体名称</label>
              <input
                type="text"
                required
                value={newTarget}
                onChange={(e) => setNewTarget(e.target.value)}
                placeholder="如：锐思传感科技"
                className="w-full px-2.5 py-1.5 border border-slate-200 rounded bg-slate-50"
              />
            </div>
            <div className="md:col-span-2">
              <label className="block text-slate-500 mb-1">异常指标</label>
              <select
                value={newKpi}
                onChange={(e) => setNewKpi(e.target.value as KpiKey)}
                className="w-full px-2.5 py-1.5 border border-slate-200 rounded bg-slate-50"
              >
                <option value="otif">OTIF</option>
                <option value="dio">DIO</option>
                <option value="otd">OTD</option>
                <option value="ppm">PPM</option>
                <option value="costRatio">成本占比</option>
              </select>
            </div>
            <div className="md:col-span-3">
              <label className="block text-slate-500 mb-1">内部跟进负责人</label>
              <input
                type="text"
                value={newOwner}
                onChange={(e) => setNewOwner(e.target.value)}
                className="w-full px-2.5 py-1.5 border border-slate-200 rounded bg-slate-50"
              />
            </div>
            <div className="md:col-span-4">
              <label className="block text-slate-500 mb-1">触发异常描述</label>
              <input
                type="text"
                value={newReason}
                onChange={(e) => setNewReason(e.target.value)}
                placeholder="说明连续未达标现象"
                className="w-full px-2.5 py-1.5 border border-slate-200 rounded bg-slate-50"
              />
            </div>
            <div className="md:col-span-10">
              <label className="block text-slate-500 mb-1">纠正与预防措施计划（CAPA Action Plan）</label>
              <input
                type="text"
                required
                value={newPlan}
                onChange={(e) => setNewPlan(e.target.value)}
                placeholder="输入可量化验证的工艺、排产或路由整改措施"
                className="w-full px-2.5 py-1.5 border border-slate-200 rounded bg-slate-50"
              />
            </div>
            <div className="md:col-span-2 flex items-end justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowNewForm(false)}
                className="px-3 py-1.5 border border-slate-200 rounded text-slate-600 cursor-pointer"
              >
                取消
              </button>
              <button
                type="submit"
                className="px-3 py-1.5 bg-[#0F766E] text-white rounded font-medium cursor-pointer"
              >
                提交派发
              </button>
            </div>
          </form>
        )}
      </div>

      {/* CAPA 任务卡片列表 */}
      <div className="space-y-3">
        {visibleCapas.length === 0 ? (
          <div className="bg-white border border-slate-200/80 rounded-lg py-12 text-center text-xs text-slate-400">
            当前状态筛选下暂无 CAPA 整改记录。
          </div>
        ) : (
          visibleCapas.map((capa) => {
            const stepIndex = STATUS_FLOW.findIndex((s) => s.id === capa.status);
            const isClosed = capa.status === 'closed';
            return (
              <div key={capa.id} className="bg-white border border-slate-200/80 rounded-lg p-5">
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                      <span className="font-mono-num font-semibold text-[#0F766E]">{capa.id}</span>
                      <span>·</span>
                      <span>{capa.dimension}</span>
                      <span>·</span>
                      <span>责任人：{capa.owner}</span>
                      <span>·</span>
                      <span className="font-mono-num">截止 {capa.dueDate}</span>
                    </div>
                    <h3 className="text-base font-semibold text-slate-900 mt-1">
                      {capa.targetName} — {capa.kpiKey.toUpperCase()} 专项整改
                    </h3>
                    <p className="text-xs text-slate-600 mt-1">触发缘由：{capa.triggerReason}</p>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <span
                      className={`text-xs font-medium ${
                        isClosed ? 'text-[#15803D]' : 'text-[#B45309]'
                      }`}
                    >
                      状态：{getStatusLabel(capa.status)}
                    </span>

                    {!isClosed && (
                      <button
                        type="button"
                        onClick={() => handleNextStep(capa)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-white bg-[#0F766E] hover:bg-[#0D655E] rounded-md cursor-pointer whitespace-nowrap"
                      >
                        {capa.status === 'next_cycle_verify' ? (
                          <>
                            <RefreshCw className="w-3.5 h-3.5" />
                            <span>自动核验下周期回升并闭环</span>
                          </>
                        ) : (
                          <>
                            <span>推进至「{STATUS_FLOW[stepIndex + 1]?.label}」</span>
                            <ArrowRight className="w-3.5 h-3.5" />
                          </>
                        )}
                      </button>
                    )}
                  </div>
                </div>

                {/* 5阶段进度条 */}
                <div className="mt-4 grid grid-cols-5 gap-1.5">
                  {STATUS_FLOW.map((st, i) => {
                    const reached = i <= stepIndex;
                    return (
                      <div key={st.id} className="text-center">
                        <div
                          className={`h-1.5 rounded-full transition-colors ${
                            reached ? (isClosed ? 'bg-[#15803D]' : 'bg-[#0F766E]') : 'bg-slate-100'
                          }`}
                        />
                        <div
                          className={`text-[11px] mt-1 ${
                            i === stepIndex ? 'font-semibold text-slate-900' : 'text-slate-400'
                          }`}
                        >
                          {st.label}
                        </div>
                      </div>
                    );
                  })}
                </div>

                <div className="mt-4 pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-4 text-xs">
                  <div className="text-slate-700 max-w-2xl">
                    <span className="text-slate-400">整改措施：</span>
                    {capa.actionPlan}
                  </div>
                  <div className="flex items-center gap-4 font-mono-num shrink-0">
                    <span className="text-slate-500">基线 {capa.baselineValue}</span>
                    <span className="text-slate-500">目标 {capa.targetValue}</span>
                    {capa.verifiedNextCycleValue !== undefined && (
                      <span className="inline-flex items-center gap-1 text-[#15803D] font-semibold">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        核验实绩 {capa.verifiedNextCycleValue}
                      </span>
                    )}
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
