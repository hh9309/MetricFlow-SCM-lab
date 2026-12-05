import { useMemo, useState } from 'react';
import {
  Activity,
  BookMarked,
  Bot,
  Calculator,
  CheckSquare,
  Code2,
  FileDown,
  GitBranch,
  LayoutDashboard,
  Menu,
  Scale,
  Sliders,
  X,
} from 'lucide-react';
import { SCM_CASES } from './data/cases';
import { filterRecords } from './utils/scmEngine';
import type {
  CapaItem,
  CapaStatus,
  KpiKey,
  ModuleId,
  ScmCaseStudy,
  ScmRecord,
  ScmWeights,
  SlicerState,
  WaiverStatus,
} from './types/scm';
import { GlobalSlicerBar } from './components/GlobalSlicerBar';
import { CockpitView } from './components/CockpitView';
import { CasesView } from './components/CasesView';
import { CaliberView } from './components/CaliberView';
import { AlgebraView } from './components/AlgebraView';
import { RootCauseView } from './components/RootCauseView';
import { ScorecardView } from './components/ScorecardView';
import { CapaView } from './components/CapaView';
import { PythonEngineView } from './components/PythonEngineView';
import { AiGuideView } from './components/AiGuideView';
import { ExportView } from './components/ExportView';

const NAV_GROUPS: Array<{
  group: string;
  items: Array<{ id: ModuleId; label: string; icon: typeof LayoutDashboard }>;
}> = [
  {
    group: '驾驶舱与案例',
    items: [
      { id: 'cockpit', label: '绩效健康驾驶舱', icon: LayoutDashboard },
      { id: 'cases', label: '六大实战案例库', icon: BookMarked },
    ],
  },
  {
    group: '口径、代数与归因',
    items: [
      { id: 'caliber', label: '口径中心与豁免', icon: Scale },
      { id: 'algebra', label: '绩效代数与权重', icon: Calculator },
      { id: 'rootcause', label: '异常归因与下钻', icon: GitBranch },
    ],
  },
  {
    group: '计分卡、CAPA与导出',
    items: [
      { id: 'scorecard', label: '供应商计分卡', icon: Activity },
      { id: 'capa', label: 'CAPA 闭环追踪', icon: CheckSquare },
      { id: 'export', label: '报告导出中心', icon: FileDown },
    ],
  },
  {
    group: '工程脚本与 AI 导引',
    items: [
      { id: 'python', label: 'Python 核算引擎', icon: Code2 },
      { id: 'ai', label: 'AI 诊断与知识切片', icon: Bot },
    ],
  },
];

const DEFAULT_SLICER: SlicerState = {
  period: '全部周期',
  region: '全部区域',
  category: '全部品类',
  supplier: '全部供应商',
  waiverMode: 'net',
};

export default function App() {
  const [casesState, setCasesState] = useState<ScmCaseStudy[]>(SCM_CASES);
  const [activeCaseId, setActiveCaseId] = useState<string>(SCM_CASES[0].id);
  const [activeModule, setActiveModule] = useState<ModuleId>('cockpit');
  const [focusKpi, setFocusKpi] = useState<KpiKey>('otif');
  const [slicer, setSlicer] = useState<SlicerState>(DEFAULT_SLICER);
  const [weightsByCase, setWeightsByCase] = useState<Record<string, ScmWeights>>(() => {
    const map: Record<string, ScmWeights> = {};
    for (const c of SCM_CASES) map[c.id] = c.defaultWeights;
    return map;
  });
  const [capas, setCapas] = useState<CapaItem[]>(() =>
    SCM_CASES.flatMap((c) => c.initialCapas)
  );
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const activeCase = useMemo(
    () => casesState.find((c) => c.id === activeCaseId) ?? casesState[0],
    [casesState, activeCaseId]
  );

  const activeWeights = weightsByCase[activeCase.id] ?? activeCase.defaultWeights;

  const filteredRecords = useMemo(
    () => filterRecords(activeCase.records, slicer),
    [activeCase.records, slicer]
  );

  const handleSelectCase = (caseId: string) => {
    setActiveCaseId(caseId);
    setSlicer(DEFAULT_SLICER);
  };

  const handleUpdateWaiver = (recordId: string, status: WaiverStatus, reason?: string) => {
    setCasesState((prev) =>
      prev.map((c) => {
        if (c.id !== activeCase.id) return c;
        return {
          ...c,
          records: c.records.map((r) =>
            r.id === recordId
              ? {
                  ...r,
                  waiverStatus: status,
                  waiverReason: reason ?? r.waiverReason,
                  waiverDays: r.waiverDays ?? Math.max(1, Number((r.otdDays - r.targetOtdDays).toFixed(1))),
                }
              : r
          ),
        };
      })
    );
  };

  const handleImportCsvRecords = (newRecords: ScmRecord[]) => {
    setCasesState((prev) =>
      prev.map((c) =>
        c.id === activeCase.id ? { ...c, records: [...c.records, ...newRecords] } : c
      )
    );
  };

  const handleCreateCapaQuick = (
    targetName: string,
    kpiKey: KpiKey,
    reason: string,
    baseline: number,
    target: number
  ) => {
    const newId = `CAPA-${Math.floor(100 + Math.random() * 899)}`;
    const item: CapaItem = {
      id: newId,
      caseId: activeCase.id,
      targetName,
      dimension: '供应商',
      kpiKey,
      triggerReason: reason,
      consecutiveMisses: 2,
      owner: '供应链绩效改进专班',
      dueDate: '2026-12-25',
      status: 'pending_response',
      actionPlan: `针对「${targetName}」${kpiKey.toUpperCase()} 异常制定产线/运力备选与前置安全缓冲方案。`,
      baselineValue: baseline,
      targetValue: target,
      createdAt: '2026-12-05',
    };
    setCapas((prev) => [item, ...prev]);
  };

  const handleAddCapa = (capa: Omit<CapaItem, 'id' | 'createdAt'>) => {
    const newId = `CAPA-${Math.floor(100 + Math.random() * 899)}`;
    setCapas((prev) => [
      { ...capa, id: newId, createdAt: '2026-12-05' },
      ...prev,
    ]);
  };

  const handleAdvanceCapa = (capaId: string, nextStatus: CapaStatus, verifiedVal?: number) => {
    setCapas((prev) =>
      prev.map((c) =>
        c.id === capaId
          ? {
              ...c,
              status: nextStatus,
              verifiedNextCycleValue: verifiedVal ?? c.verifiedNextCycleValue,
            }
          : c
      )
    );
  };

  const activeNavLabel =
    NAV_GROUPS.flatMap((g) => g.items).find((i) => i.id === activeModule)?.label ?? '绩效健康驾驶舱';

  const showSlicer = activeModule !== 'cases';

  return (
    <div className="min-h-screen flex bg-[#F6F8FA] text-[#18222F]">
      {/* 左侧导航栏（桌面固定） */}
      <aside className="no-print hidden lg:flex lg:flex-col w-60 shrink-0 bg-white border-r border-slate-200/80 sticky top-0 h-screen">
        <div className="h-14 px-5 flex items-center border-b border-slate-200/80">
          <button
            type="button"
            onClick={() => setActiveModule('cockpit')}
            className="text-left cursor-pointer"
          >
            <span className="text-base font-bold tracking-tight text-slate-900 whitespace-nowrap">
              MetricFlow SCM
            </span>
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-5">
          {NAV_GROUPS.map((group) => (
            <div key={group.group}>
              <div className="px-2.5 mb-1.5 text-[11px] font-medium text-slate-400">
                {group.group}
              </div>
              <div className="space-y-0.5">
                {group.items.map((item) => {
                  const Icon = item.icon;
                  const isActive = activeModule === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setActiveModule(item.id)}
                      className={`w-full flex items-center gap-2.5 px-2.5 py-2 rounded-md text-[13px] transition-colors whitespace-nowrap cursor-pointer ${
                        isActive
                          ? 'bg-[#0F766E]/8 text-[#0F766E] font-semibold'
                          : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                      }`}
                    >
                      <Icon className={`w-4 h-4 shrink-0 ${isActive ? 'text-[#0F766E]' : 'text-slate-400'}`} />
                      <span className="truncate">{item.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </nav>

        <div className="px-4 py-3 border-t border-slate-200/80 text-[11px] text-slate-500">
          <div className="font-medium text-slate-700 truncate">{activeCase.code} · {activeCase.industry}</div>
          <div className="mt-0.5 flex items-center gap-1.5">
            <Sliders className="w-3 h-3 text-[#0F766E]" />
            <span>口径：{slicer.waiverMode === 'net' ? '净绩效（含豁免）' : '原始毛绩效'}</span>
          </div>
        </div>
      </aside>

      {/* 移动端抽屉导航 */}
      {mobileMenuOpen && (
        <div className="no-print fixed inset-0 z-50 lg:hidden flex">
          <div className="w-64 bg-white h-full border-r border-slate-200 flex flex-col">
            <div className="h-14 px-4 flex items-center justify-between border-b border-slate-200">
              <span className="text-base font-bold text-slate-900">MetricFlow SCM</span>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                className="p-1.5 text-slate-500 hover:text-slate-900"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-4">
              {NAV_GROUPS.map((group) => (
                <div key={group.group}>
                  <div className="px-2.5 mb-1 text-[11px] font-medium text-slate-400">{group.group}</div>
                  {group.items.map((item) => {
                    const Icon = item.icon;
                    const isActive = activeModule === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => {
                          setActiveModule(item.id);
                          setMobileMenuOpen(false);
                        }}
                        className={`w-full flex items-center gap-2.5 px-2.5 py-2 rounded-md text-xs ${
                          isActive ? 'bg-[#0F766E]/10 text-[#0F766E] font-semibold' : 'text-slate-600'
                        }`}
                      >
                        <Icon className="w-4 h-4 shrink-0" />
                        <span>{item.label}</span>
                      </button>
                    );
                  })}
                </div>
              ))}
            </nav>
          </div>
          <div className="flex-1 bg-slate-900/20" onClick={() => setMobileMenuOpen(false)} />
        </div>
      )}

      {/* 主内容区 */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* 顶栏契约：左侧面包屑，右侧单一主动作 */}
        <header className="no-print h-14 bg-white border-b border-slate-200/80 px-5 flex items-center justify-between gap-8 sticky top-0 z-20">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-1.5 text-slate-600 hover:text-slate-900 rounded"
              aria-label="打开菜单"
            >
              <Menu className="w-4 h-4" />
            </button>
            <div className="flex items-center gap-2 text-xs text-slate-500 truncate">
              <span className="font-medium text-slate-800 whitespace-nowrap">供应链绩效罗盘</span>
              <span>/</span>
              <span className="text-[#0F766E] font-medium truncate">{activeNavLabel}</span>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => setActiveModule('export')}
              className="px-3.5 py-1.5 text-xs font-medium text-white bg-[#0F766E] hover:bg-[#0D655E] rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              导出评审报告
            </button>
          </div>
        </header>

        <main className="flex-1 p-5 lg:p-6 max-w-[1360px] w-full mx-auto">
          {showSlicer && (
            <GlobalSlicerBar
              cases={casesState}
              activeCaseId={activeCase.id}
              onSelectCase={handleSelectCase}
              records={activeCase.records}
              slicer={slicer}
              onChangeSlicer={setSlicer}
              onResetSlicer={() => setSlicer(DEFAULT_SLICER)}
            />
          )}

          {activeModule === 'cockpit' && (
            <CockpitView
              activeCase={activeCase}
              filteredRecords={filteredRecords}
              weights={activeWeights}
              slicer={slicer}
              capas={capas}
              onChangeSlicer={setSlicer}
              onNavigateModule={(mod, kpi) => {
                if (kpi) setFocusKpi(kpi);
                setActiveModule(mod);
              }}
              onQuickCreateCapa={handleCreateCapaQuick}
            />
          )}

          {activeModule === 'cases' && (
            <CasesView
              cases={casesState}
              activeCaseId={activeCase.id}
              onSelectCaseAndOpenCockpit={(id) => {
                handleSelectCase(id);
                setActiveModule('cockpit');
              }}
            />
          )}

          {activeModule === 'caliber' && (
            <CaliberView
              records={activeCase.records}
              onUpdateWaiver={handleUpdateWaiver}
              onImportCsvRecords={handleImportCsvRecords}
            />
          )}

          {activeModule === 'algebra' && (
            <AlgebraView
              activeCase={activeCase}
              filteredRecords={filteredRecords}
              weights={activeWeights}
              slicer={slicer}
              onChangeWeights={(next) =>
                setWeightsByCase((prev) => ({ ...prev, [activeCase.id]: next }))
              }
            />
          )}

          {activeModule === 'rootcause' && (
            <RootCauseView
              activeCase={activeCase}
              filteredRecords={filteredRecords}
              slicer={slicer}
              initialFocusKpi={focusKpi}
              onCreateCapa={handleCreateCapaQuick}
            />
          )}

          {activeModule === 'scorecard' && (
            <ScorecardView
              activeCase={activeCase}
              filteredRecords={filteredRecords}
              weights={activeWeights}
              slicer={slicer}
              onCreateCapa={handleCreateCapaQuick}
            />
          )}

          {activeModule === 'capa' && (
            <CapaView
              activeCase={activeCase}
              filteredRecords={filteredRecords}
              weights={activeWeights}
              slicer={slicer}
              capas={capas}
              onAdvanceCapa={handleAdvanceCapa}
              onAddCapa={handleAddCapa}
            />
          )}

          {activeModule === 'python' && (
            <PythonEngineView
              activeCase={activeCase}
              filteredRecords={filteredRecords}
              weights={activeWeights}
              slicer={slicer}
            />
          )}

          {activeModule === 'ai' && (
            <AiGuideView
              activeCase={activeCase}
              filteredRecords={filteredRecords}
              weights={activeWeights}
              slicer={slicer}
              capas={capas}
              onCreateCapa={handleCreateCapaQuick}
            />
          )}

          {activeModule === 'export' && (
            <ExportView
              allCases={casesState}
              activeCase={activeCase}
              filteredRecords={filteredRecords}
              weights={activeWeights}
              slicer={slicer}
              capas={capas}
              onSelectCase={handleSelectCase}
            />
          )}
        </main>
      </div>
    </div>
  );
}
