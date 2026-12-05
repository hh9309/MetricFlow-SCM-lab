import { useState } from 'react';
import {
  BookOpen,
  Check,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  PlusCircle,
  Send,
  Settings,
  Sparkles,
  X,
} from 'lucide-react';
import { computeKpiSummary, computeSupplierScorecards } from '../utils/scmEngine';
import type { CapaItem, KpiKey, ScmCaseStudy, ScmRecord, ScmWeights, SlicerState } from '../types/scm';

interface AiGuideViewProps {
  activeCase: ScmCaseStudy;
  filteredRecords: ScmRecord[];
  weights: ScmWeights;
  slicer: SlicerState;
  capas: CapaItem[];
  onCreateCapa: (targetName: string, kpiKey: KpiKey, reason: string, baseline: number, target: number) => void;
}

type LlmModelOption = 'gemini-3-flash' | 'deepseek-v4-pro';

interface ConfirmedLlmConfig {
  model: LlmModelOption;
  apiKey: string;
}

interface DiagnosisResult {
  executiveSummary: string;
  caliberConflicts: Array<{ title: string; impact: string; resolution: string }>;
  rootCauseBiases: Array<{ symptom: string; misconception: string; trueDriver: string }>;
  recommendedCapas: Array<{ target: string; action: string; expectedLift: string; priority: string }>;
}

const MODEL_META: Record<
  LlmModelOption,
  { label: string; apiModelId: string; provider: string; endpointDesc: string }
> = {
  'gemini-3-flash': {
    label: 'Gemini 3 Flash',
    apiModelId: 'gemini-3-flash-preview',
    provider: 'Google Gemini API',
    endpointDesc: 'generativelanguage.googleapis.com/v1beta',
  },
  'deepseek-v4-pro': {
    label: 'DeepSeek-V4-Pro',
    apiModelId: 'deepseek-v4-pro',
    provider: 'DeepSeek API',
    endpointDesc: 'api.deepseek.com/chat/completions',
  },
};

const STORAGE_KEY = 'metricflow_scm_llm_config_v1';

function loadInitialConfig(): ConfirmedLlmConfig | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.sessionStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<ConfirmedLlmConfig>;
    if (
      (parsed.model === 'gemini-3-flash' || parsed.model === 'deepseek-v4-pro') &&
      typeof parsed.apiKey === 'string' &&
      parsed.apiKey.trim().length > 0
    ) {
      return { model: parsed.model, apiKey: parsed.apiKey.trim() };
    }
  } catch {
    return null;
  }
  return null;
}

async function callBrowserLlm(params: {
  config: ConfirmedLlmConfig;
  systemInstruction: string;
  prompt: string;
  expectJson?: boolean;
}): Promise<string> {
  const { config, systemInstruction, prompt, expectJson } = params;
  const apiKey = config.apiKey.trim();
  if (!apiKey) {
    throw new Error('请先输入有效的 API-Key 并确认大模型后再调用。');
  }

  if (config.model === 'gemini-3-flash') {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${MODEL_META['gemini-3-flash'].apiModelId}:generateContent`;
    const body: Record<string, unknown> = {
      systemInstruction: {
        parts: [{ text: systemInstruction }],
      },
      contents: [
        {
          role: 'user',
          parts: [{ text: prompt }],
        },
      ],
    };

    if (expectJson) {
      body.generationConfig = {
        responseMimeType: 'application/json',
        responseSchema: {
          type: 'OBJECT',
          properties: {
            executiveSummary: { type: 'STRING' },
            caliberConflicts: {
              type: 'ARRAY',
              items: {
                type: 'OBJECT',
                properties: {
                  title: { type: 'STRING' },
                  impact: { type: 'STRING' },
                  resolution: { type: 'STRING' },
                },
                required: ['title', 'impact', 'resolution'],
              },
            },
            rootCauseBiases: {
              type: 'ARRAY',
              items: {
                type: 'OBJECT',
                properties: {
                  symptom: { type: 'STRING' },
                  misconception: { type: 'STRING' },
                  trueDriver: { type: 'STRING' },
                },
                required: ['symptom', 'misconception', 'trueDriver'],
              },
            },
            recommendedCapas: {
              type: 'ARRAY',
              items: {
                type: 'OBJECT',
                properties: {
                  target: { type: 'STRING' },
                  action: { type: 'STRING' },
                  expectedLift: { type: 'STRING' },
                  priority: { type: 'STRING' },
                },
                required: ['target', 'action', 'expectedLift', 'priority'],
              },
            },
          },
          required: ['executiveSummary', 'caliberConflicts', 'rootCauseBiases', 'recommendedCapas'],
        },
      };
    }

    const res = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': apiKey,
      },
      body: JSON.stringify(body),
    });

    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const errMsg = data?.error?.message || `HTTP ${res.status}`;
      throw new Error(`Gemini 3 Flash 调用失败：${errMsg}`);
    }

    const text = data?.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!text) {
      throw new Error('Gemini 3 Flash 未返回有效文本内容，请检查密钥权限或网络环境。');
    }
    return text;
  }

  // DeepSeek-V4-Pro (OpenAI-compatible REST endpoint, browser direct call)
  const res = await fetch('https://api.deepseek.com/chat/completions', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model: MODEL_META['deepseek-v4-pro'].apiModelId,
      messages: [
        { role: 'system', content: systemInstruction },
        { role: 'user', content: prompt },
      ],
      ...(expectJson ? { response_format: { type: 'json_object' } } : {}),
    }),
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const errMsg = data?.error?.message || `HTTP ${res.status}`;
    throw new Error(`DeepSeek-V4-Pro 调用失败：${errMsg}`);
  }

  const text = data?.choices?.[0]?.message?.content;
  if (!text) {
    throw new Error('DeepSeek-V4-Pro 未返回有效文本内容，请检查 API-Key 是否有效。');
  }
  return text;
}

function extractJsonObject(raw: string): DiagnosisResult {
  const cleaned = raw
    .trim()
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/```$/i, '')
    .trim();
  return JSON.parse(cleaned) as DiagnosisResult;
}

const KNOWLEDGE_SLICES = [
  {
    id: 'caliber',
    title: '01. 口径冲突消解切片',
    subtitle: '解决计划、物流、财务与采购“各说各话”',
    items: [
      {
        topic: '出库时间 vs 物理上架（GRN）时间错位',
        pitfall: '供应商以“按时发货离开工厂”自称 OTIF 100%，而产线或 RDC 仓库实际晚收货 3 天。',
        standard: 'MetricFlow 强制以目的仓 WMS 物理上架扫码（GRN）或有效电子回单（ePOD）作为唯一交付终止节点。',
      },
      {
        topic: '不可抗力豁免与毛/净双口径并行',
        pitfall: '一刀切不豁免会导致承运商拒绝接高风险航线；随意口头豁免又会掩盖真实供应链脆弱性。',
        standard: '建立双轨制：所有原始单据计入“毛 OTIF”反映客户体感，经二级凭证审批的豁免单在“净 OTIF”中剥离以公平考核供应商。',
      },
      {
        topic: '战略长协锁价库存对运营 DIO 的污染',
        pitfall: '为锁定年度低价大宗芯片/原料而进行的战略备库被混入日常 DIO，导致计划团队指标虚高。',
        standard: '通过账套专项标识（Strategic Pool Flag）剥离 CFO 签批的战略库龄，运营 DIO 仅反映日常周转健康度。',
      },
    ],
  },
  {
    id: 'bias',
    title: '02. 根因定位偏差切片',
    subtitle: '穿透表象数据，防止错误归责与盲目开方',
    items: [
      {
        topic: '“缺货表象”掩盖“上游产能瓶颈与预测漂移”',
        pitfall: '将所有短缺一律归咎于物流配送慢或仓库拣货滞后。',
        standard: '按“供应商-线路-SKU”三层贡献度瀑布拆解，先区分是 ASN 承诺阶段已短缺（产能问题）还是在途超时（干线问题）。',
      },
      {
        topic: '均值掩盖结构性尾部风险',
        pitfall: '整体 OTIF 达到 94% 看似接近目标，但其中某单一核心 Tier-1 传感器件 OTIF 仅 72%，直接拖垮整机装配。',
        standard: '必须使用品类 × 区域热力矩阵与供应商计分卡四象限切片，锁定高 GMV 低得分的关键拖累项。',
      },
    ],
  },
  {
    id: 'trap',
    title: '03. 考核机制误区切片',
    subtitle: '防止指标博弈（Goodhart 定律）',
    items: [
      {
        topic: '唯 OTIF 单指标考核诱发“拆单加急空运”',
        pitfall: '只考核 OTIF 达成率，促使业务部门不计代价拆单、包车或空运补料，导致履约成本占比失控。',
        standard: '采用五维代数权重约束，将“履约成本占比”纳入 15%–20% 刚性权重，形成效率与成本的制衡。',
      },
      {
        topic: '单边压降 DIO 引发安全库存击穿',
        pitfall: '强压季度末降库存冲刺 DIO，导致下月初大面积缺货，OTIF 断崖式下跌。',
        standard: '在绩效代数模型中设定 DIO 与 OTIF 联动惩罚，一旦 OTIF 低于 90%，DIO 降本得分自动折半或封顶。',
      },
    ],
  },
];

export function AiGuideView({
  activeCase,
  filteredRecords,
  weights,
  slicer,
  capas,
  onCreateCapa,
}: AiGuideViewProps) {
  const [confirmedConfig, setConfirmedConfig] = useState<ConfirmedLlmConfig | null>(() => loadInitialConfig());
  const [settingsOpen, setSettingsOpen] = useState(false);

  // Modal draft states
  const [draftModel, setDraftModel] = useState<LlmModelOption>(confirmedConfig?.model ?? 'gemini-3-flash');
  const [draftApiKey, setDraftApiKey] = useState<string>(confirmedConfig?.apiKey ?? '');
  const [showKeyText, setShowKeyText] = useState(false);
  const [modalError, setModalError] = useState<string | null>(null);

  const [focusTopic, setFocusTopic] = useState('全面异常归因与口径一致性审查');
  const [diagnosing, setDiagnosing] = useState(false);
  const [diagError, setDiagError] = useState<string | null>(null);
  const [diagnosis, setDiagnosis] = useState<DiagnosisResult | null>(null);

  const [activeSliceId, setActiveSliceId] = useState(KNOWLEDGE_SLICES[0].id);
  const [adoptedTargets, setAdoptedTargets] = useState<Record<string, boolean>>({});

  // Chat Q&A dialog state
  const [chatInput, setChatInput] = useState('');
  const [chatLoading, setChatLoading] = useState(false);
  const [chatError, setChatError] = useState<string | null>(null);
  const [messages, setMessages] = useState<Array<{ role: 'user' | 'model'; text: string; modelLabel?: string }>>([]);

  const summary = computeKpiSummary(filteredRecords, activeCase.targets, weights, slicer.waiverMode);
  const scorecards = computeSupplierScorecards(filteredRecords, activeCase.targets, weights, slicer.waiverMode);
  const caseCapas = capas.filter((c) => c.caseId === activeCase.id);

  const isKeyReady = Boolean(confirmedConfig && confirmedConfig.apiKey.trim().length > 0);

  const openModelSettings = () => {
    setDraftModel(confirmedConfig?.model ?? 'gemini-3-flash');
    setDraftApiKey(confirmedConfig?.apiKey ?? '');
    setModalError(null);
    setSettingsOpen(true);
  };

  const handleConfirmModel = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanedKey = draftApiKey.trim();
    if (!cleanedKey) {
      setModalError('请先手工输入有效的 API-Key，所有大模型调用均需凭密钥执行。');
      return;
    }
    const nextConfig: ConfirmedLlmConfig = { model: draftModel, apiKey: cleanedKey };
    setConfirmedConfig(nextConfig);
    try {
      window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify(nextConfig));
    } catch {
      // Ignore storage errors
    }
    setModalError(null);
    setDiagError(null);
    setChatError(null);
    setSettingsOpen(false);
  };

  const handleClearKey = () => {
    setConfirmedConfig(null);
    setDraftApiKey('');
    setModalError(null);
    try {
      window.sessionStorage.removeItem(STORAGE_KEY);
    } catch {
      // Ignore storage errors
    }
    setSettingsOpen(false);
  };

  const buildContextSummary = () => {
    return JSON.stringify(
      {
        caseCode: activeCase.code,
        caseTitle: activeCase.title,
        industry: activeCase.industry,
        painPoint: activeCase.painPoint,
        slicer,
        targets: activeCase.targets,
        weights,
        currentKpiSummary: {
          otifNetOrActive: summary.otif,
          otifRaw: summary.otifRaw,
          dio: summary.dio,
          otd: summary.otd,
          ppm: summary.ppm,
          costRatio: summary.costRatio,
          compositeScore: summary.compositeScore,
          waivedRecordCount: summary.waivedCount,
          totalRecords: summary.recordCount,
        },
        supplierScorecards: scorecards.map((s) => ({
          name: s.supplierName,
          grade: s.grade,
          score: s.compositeScore,
          otif: s.otif,
          dio: s.dio,
          otd: s.otd,
          ppm: s.ppm,
          costRatio: s.costRatio,
          issue: s.primaryIssue,
        })),
        openCapas: caseCapas.map((c) => ({
          id: c.id,
          target: c.targetName,
          kpi: c.kpiKey,
          status: c.status,
          reason: c.triggerReason,
        })),
      },
      null,
      2
    );
  };

  const handleRunDiagnosis = async () => {
    if (!confirmedConfig || !confirmedConfig.apiKey.trim()) {
      setDiagError('请先点击标题右侧齿轮图标，输入 API-Key 并确认大模型后再运行异常诊断。');
      openModelSettings();
      return;
    }

    setDiagnosing(true);
    setDiagError(null);
    try {
      const prompt = `你是一名资深的全球供应链绩效架构师与运营诊断顾问（MetricFlow SCM 核心专家）。
请基于以下当前系统切片上下文数据，进行深度绩效异常归因、指标口径冲突识别、考核误区纠偏，并生成可落地的 CAPA 整改建议。

【重点关注议题】
${focusTopic}

【当前供应链实时切片上下文】
${buildContextSummary()}

请严格以合法 JSON 对象格式输出，不要附加多余解释文字，必须包含以下字段：
{
  "executiveSummary": "2-3句话的核心诊断总结",
  "caliberConflicts": [{"title": "...", "impact": "...", "resolution": "..."}],
  "rootCauseBiases": [{"symptom": "...", "misconception": "...", "trueDriver": "..."}],
  "recommendedCapas": [{"target": "...", "action": "...", "expectedLift": "...", "priority": "高/中/低"}]
}`;

      const raw = await callBrowserLlm({
        config: confirmedConfig,
        systemInstruction:
          '你是一个严谨的供应链绩效诊断引擎，始终严格输出合法 JSON，使用专业克制的简体中文，严格基于输入切片数据进行推演。',
        prompt,
        expectJson: true,
      });

      const parsed = extractJsonObject(raw);
      setDiagnosis(parsed);
      setAdoptedTargets({});
    } catch (err) {
      setDiagError(err instanceof Error ? err.message : '诊断请求异常，请检查 API-Key 与网络。');
    } finally {
      setDiagnosing(false);
    }
  };

  const handleSendChat = async (questionOverride?: string) => {
    const q = (questionOverride ?? chatInput).trim();
    if (!q || chatLoading) return;

    if (!confirmedConfig || !confirmedConfig.apiKey.trim()) {
      setChatError('请先点击标题右侧齿轮图标，手工输入 API-Key 并确认大模型（Gemini 3 Flash / DeepSeek-V4-Pro）后再提问。');
      openModelSettings();
      return;
    }

    setChatError(null);
    const nextHistory = [...messages, { role: 'user' as const, text: q }];
    setMessages(nextHistory);
    if (!questionOverride) setChatInput('');
    setChatLoading(true);

    try {
      const historyBlock = messages
        .slice(-6)
        .map((m) => `${m.role === 'user' ? '用户' : '顾问'}: ${m.text}`)
        .join('\n');

      const prompt = `【当前系统数据上下文】
${buildContextSummary()}

${historyBlock ? `【历史对话】\n${historyBlock}\n` : ''}
【用户最新问题】
${q}`;

      const reply = await callBrowserLlm({
        config: confirmedConfig,
        systemInstruction:
          '你是 MetricFlow SCM 供应链绩效罗盘的专家级顾问。请结合用户提供的当前系统切片数据上下文，用简洁、结构化、务实的简体中文解答指标公式、口径冲突、根因拆解及 CAPA 闭环管理问题。尽量引用上下文中的真实数值与供应商名称。',
        prompt,
      });

      setMessages([
        ...nextHistory,
        {
          role: 'model',
          text: reply,
          modelLabel: MODEL_META[confirmedConfig.model].label,
        },
      ]);
    } catch (err) {
      setChatError(err instanceof Error ? err.message : '请求异常，请核对 API-Key 与网络连通性。');
    } finally {
      setChatLoading(false);
    }
  };

  const activeSlice = KNOWLEDGE_SLICES.find((s) => s.id === activeSliceId) ?? KNOWLEDGE_SLICES[0];

  return (
    <div className="space-y-5">
      {/* 顶部标题栏：最右侧放置小齿轮大模型设置图标 */}
      <div className="bg-white border border-slate-200/80 rounded-lg p-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0 flex-1">
            <h2 className="text-base font-semibold text-slate-900">AI 异常归因问诊与绩效知识切片导引</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              支持浏览器直连调用（适配 GitHub 纯静态部署），需先配置 API-Key 并确认大模型后方可发起诊断与问答
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <select
              value={focusTopic}
              onChange={(e) => setFocusTopic(e.target.value)}
              className="bg-slate-50 border border-slate-200 rounded-md px-3 py-2 text-xs text-slate-800 cursor-pointer"
            >
              <option value="全面异常归因与口径一致性审查">全面异常归因与口径一致性审查</option>
              <option value="毛/净 OTIF 口径差异与不可抗力豁免审计">毛/净 OTIF 口径差异与豁免审计</option>
              <option value="DIO 压降与缺货风险平衡评估">DIO 压降与缺货风险平衡评估</option>
              <option value="头部拖累供应商 CAPA 优先级规划">头部拖累供应商 CAPA 优先级规划</option>
            </select>

            <button
              type="button"
              disabled={diagnosing}
              onClick={handleRunDiagnosis}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-[#0F766E] hover:bg-[#0D655E] disabled:opacity-60 rounded-md cursor-pointer whitespace-nowrap"
            >
              {diagnosing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
              <span>{diagnosing ? '正在深度诊断...' : '运行 AI 全景异常诊断'}</span>
            </button>

            {/* 标题最右侧：小齿轮设置大模型图标按钮 */}
            <button
              type="button"
              onClick={openModelSettings}
              aria-label="设置大模型与 API-Key"
              title="设置大模型与 API-Key"
              className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-md border transition-colors cursor-pointer whitespace-nowrap ${
                isKeyReady
                  ? 'bg-slate-50 border-[#0F766E]/40 text-[#0F766E] hover:bg-[#0F766E]/5'
                  : 'bg-amber-50 border-amber-300 text-[#92400E] hover:bg-amber-100/70'
              }`}
            >
              <Settings className="w-4 h-4" />
              <span>{isKeyReady && confirmedConfig ? MODEL_META[confirmedConfig.model].label : '配置大模型'}</span>
            </button>
          </div>
        </div>

        {/* 密钥前置校验提示条 */}
        {!isKeyReady && (
          <div className="mt-3.5 px-3.5 py-2.5 bg-amber-50/70 border border-amber-200 rounded-md flex flex-wrap items-center justify-between gap-2 text-xs text-[#92400E]">
            <div className="flex items-center gap-2">
              <KeyRound className="w-3.5 h-3.5 shrink-0" />
              <span>当前尚未输入 API-Key，请点击右侧小齿轮图标输入密钥并确认大模型（Gemini 3 Flash / DeepSeek-V4-Pro）。</span>
            </div>
            <button
              type="button"
              onClick={openModelSettings}
              className="font-medium underline hover:text-slate-900 cursor-pointer whitespace-nowrap"
            >
              立即设置 API-Key
            </button>
          </div>
        )}
      </div>

      {/* 结构化诊断结果区 */}
      {diagError && (
        <div className="bg-rose-50 border border-rose-200 rounded-lg p-4 text-xs text-[#991B1B]">
          {diagError}
        </div>
      )}

      {diagnosis && (
        <div className="bg-white border border-[#0F766E]/30 rounded-lg p-5 space-y-5">
          <div>
            <div className="text-xs font-medium text-[#0F766E]">
              诊断核心结论（{focusTopic} · {confirmedConfig ? MODEL_META[confirmedConfig.model].label : ''}）
            </div>
            <p className="text-sm text-slate-900 mt-1.5 leading-relaxed">{diagnosis.executiveSummary}</p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="p-4 bg-slate-50 border border-slate-200/80 rounded-md">
              <h4 className="text-xs font-semibold text-slate-900 mb-2.5">识别到的口径冲突</h4>
              <div className="space-y-3">
                {diagnosis.caliberConflicts.map((c, idx) => (
                  <div key={idx} className="text-xs pb-2.5 border-b border-slate-200/70 last:border-0 last:pb-0">
                    <div className="font-medium text-slate-900">{c.title}</div>
                    <div className="text-slate-600 mt-0.5">偏差影响：{c.impact}</div>
                    <div className="text-[#0F766E] mt-0.5">统一方案：{c.resolution}</div>
                  </div>
                ))}
              </div>
            </div>

            <div className="p-4 bg-slate-50 border border-slate-200/80 rounded-md">
              <h4 className="text-xs font-semibold text-slate-900 mb-2.5">根因定位偏差与考核纠偏</h4>
              <div className="space-y-3">
                {diagnosis.rootCauseBiases.map((b, idx) => (
                  <div key={idx} className="text-xs pb-2.5 border-b border-slate-200/70 last:border-0 last:pb-0">
                    <div className="font-medium text-slate-900">表象：{b.symptom}</div>
                    <div className="text-[#B45309] mt-0.5">常见误判：{b.misconception}</div>
                    <div className="text-slate-700 mt-0.5">真实驱动：{b.trueDriver}</div>
                  </div>
                ))}
              </div>
            </div>
          </div>

          <div>
            <h4 className="text-xs font-semibold text-slate-900 mb-2.5">AI 推荐 CAPA 整改清单（一键转入追踪器）</h4>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {diagnosis.recommendedCapas.map((rec, idx) => {
                const key = `${rec.target}-${idx}`;
                const done = adoptedTargets[key];
                return (
                  <div key={key} className="p-3.5 border border-slate-200 rounded-md flex items-start justify-between gap-3">
                    <div className="text-xs">
                      <div className="font-semibold text-slate-900">
                        {rec.target} · 优先级 {rec.priority}
                      </div>
                      <p className="text-slate-600 mt-1">{rec.action}</p>
                      <div className="text-[#0F766E] mt-1">预期收益：{rec.expectedLift}</div>
                    </div>
                    <button
                      type="button"
                      disabled={done}
                      onClick={() => {
                        onCreateCapa(
                          rec.target,
                          'otif',
                          `AI 诊断建议：${rec.action}`,
                          summary.otif,
                          activeCase.targets.otif
                        );
                        setAdoptedTargets((prev) => ({ ...prev, [key]: true }));
                      }}
                      className={`px-2.5 py-1 text-[11px] font-medium rounded border shrink-0 cursor-pointer ${
                        done
                          ? 'bg-slate-50 text-slate-400 border-slate-200 cursor-default'
                          : 'text-[#0F766E] border-[#0F766E]/40 hover:bg-[#0F766E]/5'
                      }`}
                    >
                      {done ? (
                        '已派发'
                      ) : (
                        <span className="inline-flex items-center gap-1">
                          <PlusCircle className="w-3 h-3" />
                          采纳派发
                        </span>
                      )}
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* 下半部分：左 大模型回答问题对话框 + 右 绩效要素切片导引 */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-6 bg-white border border-slate-200/80 rounded-lg p-5 flex flex-col justify-between min-h-[400px]">
          <div>
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-slate-900">大模型回答问题对话框</h3>
              <span className="text-[11px] font-mono-num text-slate-500">
                {isKeyReady && confirmedConfig
                  ? `已就绪 · ${MODEL_META[confirmedConfig.model].label}`
                  : '未输入 API-Key'}
              </span>
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              由浏览器直连所选大模型，结合当前切片数据实时解答指标口径、异常根因与改进建议
            </p>

            <div className="flex flex-wrap gap-1.5 mt-3">
              {[
                '当前毛OTIF与净OTIF差异的原因是什么？',
                '哪家供应商最应该优先派发CAPA？',
                '如何压低DIO而不伤害OTIF？',
              ].map((q) => (
                <button
                  key={q}
                  type="button"
                  onClick={() => handleSendChat(q)}
                  className="px-2.5 py-1 text-[11px] bg-slate-50 hover:bg-slate-100 text-slate-700 border border-slate-200/80 rounded cursor-pointer"
                >
                  {q}
                </button>
              ))}
            </div>

            <div className="mt-4 space-y-3 max-h-64 overflow-y-auto pr-1">
              {messages.length === 0 ? (
                <div className="py-10 text-center text-xs text-slate-400">
                  {isKeyReady
                    ? '点击上方快捷问题或输入您想诊断的供应链指标议题。'
                    : '请先点击右上角齿轮图标设置 API-Key 并确认大模型后开始对话。'}
                </div>
              ) : (
                messages.map((m, i) => (
                  <div
                    key={i}
                    className={`p-3 rounded-md text-xs leading-relaxed whitespace-pre-wrap ${
                      m.role === 'user'
                        ? 'bg-[#0F766E]/8 text-slate-900 ml-8 border border-[#0F766E]/20'
                        : 'bg-slate-50 text-slate-800 mr-6 border border-slate-200/80'
                    }`}
                  >
                    <div className="text-[11px] font-medium text-slate-400 mb-1">
                      {m.role === 'user' ? '我的提问' : `${m.modelLabel || '大模型'} 回答`}
                    </div>
                    {m.text}
                  </div>
                ))
              )}
              {chatLoading && (
                <div className="p-3 bg-slate-50 border border-slate-200/80 rounded-md text-xs text-slate-500 flex items-center gap-2">
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-[#0F766E]" />
                  <span>正在请求 {confirmedConfig ? MODEL_META[confirmedConfig.model].label : '大模型'} 推演分析...</span>
                </div>
              )}
              {chatError && (
                <div className="p-3 bg-rose-50 border border-rose-200 rounded-md text-xs text-[#991B1B]">
                  {chatError}
                </div>
              )}
            </div>
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleSendChat();
            }}
            className="mt-4 pt-3 border-t border-slate-100 flex items-center gap-2"
          >
            <input
              type="text"
              value={chatInput}
              onChange={(e) => setChatInput(e.target.value)}
              placeholder={isKeyReady ? '输入指标口径或异常诊断问题...' : '需先配置 API-Key 后方可提问...'}
              className="flex-1 px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-md focus:outline-none focus:border-[#0F766E]"
            />
            <button
              type="submit"
              disabled={chatLoading || !chatInput.trim()}
              className="inline-flex items-center gap-1 px-3.5 py-2 text-xs font-medium text-white bg-[#0F766E] hover:bg-[#0D655E] disabled:opacity-50 rounded-md cursor-pointer"
            >
              <Send className="w-3.5 h-3.5" />
              <span>发送</span>
            </button>
          </form>
        </div>

        {/* 绩效要素切片导引 */}
        <div className="lg:col-span-6 bg-white border border-slate-200/80 rounded-lg p-5">
          <div className="flex items-center gap-1.5 text-xs font-medium text-[#0F766E]">
            <BookOpen className="w-3.5 h-3.5" />
            <span>绩效要素切片知识导引</span>
          </div>
          <h3 className="text-sm font-semibold text-slate-900 mt-1">供应链绩效治理高频误区图谱</h3>

          <div className="flex items-center gap-1 bg-slate-100 p-0.5 rounded-md mt-3">
            {KNOWLEDGE_SLICES.map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() => setActiveSliceId(s.id)}
                className={`flex-1 px-2.5 py-1.5 text-xs font-medium rounded transition-colors cursor-pointer whitespace-nowrap truncate ${
                  activeSliceId === s.id ? 'bg-white text-[#0F766E] shadow-xs' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {s.title}
              </button>
            ))}
          </div>

          <p className="text-xs text-slate-500 mt-3">{activeSlice.subtitle}</p>

          <div className="mt-3 space-y-3">
            {activeSlice.items.map((item, idx) => (
              <div key={idx} className="p-3.5 bg-slate-50/70 border border-slate-200/80 rounded-md text-xs">
                <div className="font-semibold text-slate-900">{item.topic}</div>
                <div className="text-[#B45309] mt-1.5">常见误区：{item.pitfall}</div>
                <div className="text-[#0F766E] mt-1">治理标准：{item.standard}</div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* 小齿轮触发的大模型设置对话框 */}
      {settingsOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/35 px-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="llm-settings-title"
        >
          <div className="bg-white border border-slate-200 rounded-lg w-full max-w-md p-5 shadow-lg">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <Settings className="w-4 h-4 text-[#0F766E]" />
                <h3 id="llm-settings-title" className="text-sm font-semibold text-slate-900">
                  大模型设置（浏览器直连调用）
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setSettingsOpen(false)}
                className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
                aria-label="关闭设置弹窗"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleConfirmModel} className="mt-4 space-y-4">
              {/* 1. 手工输入 API-Key */}
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  1. 手工输入 API-Key（必填，未配置前禁止调用）
                </label>
                <div className="relative">
                  <input
                    type={showKeyText ? 'text' : 'password'}
                    value={draftApiKey}
                    onChange={(e) => {
                      setDraftApiKey(e.target.value);
                      setModalError(null);
                    }}
                    placeholder={
                      draftModel === 'gemini-3-flash'
                        ? '输入 Google Gemini API-Key (AIza...)'
                        : '输入 DeepSeek API-Key (sk-...)'
                    }
                    className="w-full pl-3 pr-9 py-2 text-xs font-mono-num bg-slate-50 border border-slate-200 rounded-md focus:outline-none focus:border-[#0F766E]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowKeyText(!showKeyText)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                    aria-label={showKeyText ? '隐藏密钥' : '显示密钥'}
                  >
                    {showKeyText ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                  </button>
                </div>
              </div>

              {/* 2. 选择两个大模型 */}
              <div>
                <div className="text-xs font-medium text-slate-700 mb-1.5">2. 选择大模型</div>
                <div className="grid grid-cols-1 gap-2">
                  {(['gemini-3-flash', 'deepseek-v4-pro'] as const).map((mKey) => {
                    const info = MODEL_META[mKey];
                    const selected = draftModel === mKey;
                    return (
                      <button
                        key={mKey}
                        type="button"
                        onClick={() => setDraftModel(mKey)}
                        className={`text-left p-3 rounded-md border transition-colors cursor-pointer flex items-center justify-between ${
                          selected
                            ? 'bg-[#0F766E]/5 border-[#0F766E]'
                            : 'bg-white border-slate-200 hover:bg-slate-50'
                        }`}
                      >
                        <div>
                          <div className="text-xs font-semibold text-slate-900">{info.label}</div>
                          <div className="text-[11px] text-slate-500 font-mono-num mt-0.5">
                            {info.apiModelId} · {info.endpointDesc}
                          </div>
                        </div>
                        {selected && <Check className="w-4 h-4 text-[#0F766E] shrink-0" />}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="p-2.5 bg-slate-50 border border-slate-200/80 rounded text-[11px] text-slate-500 leading-relaxed">
                安全提示：适用于 GitHub 静态页面部署，API-Key 仅保存于当前浏览器会话（sessionStorage），由浏览器直接向所选模型官方接口发起 HTTPS 请求，不会经过或存储于第三方服务器。
              </div>

              {modalError && (
                <div className="text-xs text-[#B91C1C] bg-rose-50 border border-rose-200 rounded px-3 py-2">
                  {modalError}
                </div>
              )}

              {/* 3. 确认大模型 */}
              <div className="pt-2 border-t border-slate-100 flex items-center justify-between gap-2">
                {isKeyReady ? (
                  <button
                    type="button"
                    onClick={handleClearKey}
                    className="px-3 py-1.5 text-xs text-slate-500 hover:text-[#B91C1C] cursor-pointer"
                  >
                    清除已存密钥
                  </button>
                ) : (
                  <span />
                )}
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setSettingsOpen(false)}
                    className="px-3 py-1.5 text-xs text-slate-600 border border-slate-200 rounded-md hover:bg-slate-50 cursor-pointer"
                  >
                    取消
                  </button>
                  <button
                    type="submit"
                    className="px-4 py-1.5 text-xs font-medium text-white bg-[#0F766E] hover:bg-[#0D655E] rounded-md cursor-pointer"
                  >
                    3. 确认大模型
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
