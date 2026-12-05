import { ArrowRight, Check } from 'lucide-react';
import { computeKpiSummary } from '../utils/scmEngine';
import type { ScmCaseStudy } from '../types/scm';

interface CasesViewProps {
  cases: ScmCaseStudy[];
  activeCaseId: string;
  onSelectCaseAndOpenCockpit: (caseId: string) => void;
}

export function CasesView({
  cases,
  activeCaseId,
  onSelectCaseAndOpenCockpit,
}: CasesViewProps) {
  return (
    <div className="space-y-5">
      <div className="bg-white border border-slate-200/80 rounded-lg px-5 py-4">
        <h2 className="text-base font-semibold text-slate-900">六大供应链绩效实战案例库</h2>
        <p className="text-xs text-slate-500 mt-1">
          覆盖跨国制造、快消多仓、电子质检、跨境海运、大促峰值与区域分销六大典型场景。点击任意案例即可将全套订单流水、口径基线与 CAPA 账本装载至全站工作台。
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {cases.map((c, idx) => {
          const isActive = c.id === activeCaseId;
          const summary = computeKpiSummary(c.records, c.targets, c.defaultWeights, 'net');
          return (
            <div
              key={c.id}
              className={`bg-white rounded-lg border p-5 flex flex-col justify-between transition-colors ${
                isActive ? 'border-[#0F766E] ring-1 ring-[#0F766E]/20' : 'border-slate-200/80'
              }`}
            >
              <div>
                <div className="flex items-center justify-between gap-2 text-xs text-slate-500">
                  <div className="flex items-center gap-2 truncate">
                    <span className="font-mono-num text-[#0F766E] font-semibold">0{idx + 1}.</span>
                    <span>{c.industry}</span>
                    <span>·</span>
                    <span className="truncate">{c.regionFocus}</span>
                  </div>
                  {isActive && (
                    <span className="flex items-center gap-1 text-xs font-medium text-[#0F766E] shrink-0">
                      <Check className="w-3.5 h-3.5" />
                      当前载入
                    </span>
                  )}
                </div>

                <h3 className="text-base font-semibold text-slate-900 mt-2">{c.title}</h3>
                <p className="text-xs text-slate-600 mt-1.5 leading-relaxed">{c.summary}</p>

                <div className="mt-4 pt-3 border-t border-slate-100 space-y-1.5 text-xs">
                  <div>
                    <span className="text-slate-400">核心痛点：</span>
                    <span className="text-slate-700">{c.painPoint}</span>
                  </div>
                  <div>
                    <span className="text-slate-400">治理目标：</span>
                    <span className="text-slate-700">{c.objective}</span>
                  </div>
                </div>
              </div>

              <div className="mt-4 pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-4 text-xs font-mono-num text-slate-600">
                  <span>OTIF <strong className="text-slate-900">{summary.otif}%</strong></span>
                  <span>DIO <strong className="text-slate-900">{summary.dio}天</strong></span>
                  <span>PPM <strong className="text-slate-900">{summary.ppm}</strong></span>
                  <span>综合 <strong className="text-[#0F766E]">{summary.compositeScore}分</strong></span>
                </div>

                <button
                  type="button"
                  onClick={() => onSelectCaseAndOpenCockpit(c.id)}
                  className={`px-3.5 py-1.5 text-xs font-medium rounded-md flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    isActive
                      ? 'bg-[#0F766E] text-white'
                      : 'bg-slate-50 text-slate-800 border border-slate-200 hover:border-[#0F766E] hover:text-[#0F766E]'
                  }`}
                >
                  <span>{isActive ? '进入驾驶舱查看' : '载入此案例'}</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
