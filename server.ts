import 'dotenv/config';
import express from 'express';
import fs from 'fs/promises';
import os from 'os';
import path from 'path';
import { execFile } from 'child_process';
import { promisify } from 'util';
import { fileURLToPath } from 'url';
import { GoogleGenAI, Type } from '@google/genai';

const execFileAsync = promisify(execFile);
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

let cachedPythonCmd: string | null = null;
let pythonProbe: Promise<string> | null = null;

/** 跨平台解析可用的 Python 3 解释器（Windows 通常只有 python，没有 python3） */
async function resolvePythonCommand(): Promise<string> {
  if (cachedPythonCmd) return cachedPythonCmd;
  if (!pythonProbe) {
    pythonProbe = (async () => {
      const candidates = process.platform === 'win32' ? ['python', 'python3', 'py'] : ['python3', 'python'];
      for (const cmd of candidates) {
        try {
          await execFileAsync(cmd, ['--version'], { timeout: 5000 });
          cachedPythonCmd = cmd;
          return cmd;
        } catch {
          // try next candidate
        }
      }
      throw new Error('未找到可用的 Python 3 解释器，请安装 Python 3 并确保 python / python3 在 PATH 中。');
    })();
  }
  try {
    return await pythonProbe;
  } catch (err) {
    pythonProbe = null;
    throw err;
  }
}

const app = express();
app.use(express.json({ limit: '2mb' }));

function createGeminiClient() {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new Error('MISSING_GEMINI_API_KEY');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function handleGeminiError(err: unknown, res: express.Response) {
  const message = err instanceof Error ? err.message : String(err);
  if (message === 'MISSING_GEMINI_API_KEY') {
    return res.status(400).json({
      error: '未检测到有效的 GEMINI_API_KEY，请在 Settings > Secrets 面板中配置密钥后重试。',
    });
  }
  if (message.includes('PERMISSION_DENIED') || message.includes('API_KEY_INVALID') || message.includes('403') || message.includes('400')) {
    return res.status(403).json({
      error: 'Gemini API 密钥无效或权限不足，请在 Settings > Secrets 面板检查您的密钥设置。',
    });
  }
  if (message.includes('RESOURCE_EXHAUSTED') || message.includes('429')) {
    return res.status(429).json({
      error: '当前 API 配额已达上限，请稍后再试或在 Settings > Secrets 中切换计费密钥。',
    });
  }
  return res.status(500).json({
    error: `AI 诊断服务调用失败：${message}`,
  });
}

app.post('/api/ai/diagnose', async (req, res) => {
  try {
    const ai = createGeminiClient();
    const { contextSummary, focusTopic } = req.body as {
      contextSummary: string;
      focusTopic?: string;
    };

    if (!contextSummary) {
      return res.status(400).json({ error: '缺少供应链绩效上下文数据。' });
    }

    const prompt = `你是一名资深的全球供应链绩效架构师与运营诊断顾问（MetricFlow SCM 核心专家）。
请基于以下当前系统切片上下文数据，进行深度绩效异常归因、指标口径冲突识别、考核误区纠偏，并生成可落地的 CAPA 整改建议。

【重点关注议题】
${focusTopic || '全面异常归因与口径一致性审查'}

【当前供应链实时切片上下文】
${contextSummary}

要求：
1. 必须使用专业、克制、数据驱动的简体中文表达。
2. 明确指出可能存在的“口径冲突”（例如财务DIO与仓库周转天数节点差异、毛交付OTIF与豁免后净OTIF差异、到港vs签收统计节点错位）。
3. 指出常见“根因定位偏差与考核误区”（例如只考核单一准时率导致供应商拆单交付推高履约成本，或盲目压低DIO引发缺货）。
4. 提出的 CAPA 改善建议必须具体到责任主体、动作和量化预期收益。`;

    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: prompt,
      config: {
        systemInstruction:
          '你是一个严谨的供应链绩效诊断引擎，始终输出符合 JSON Schema 的结构化简体中文分析，不编造不存在的数据，严格基于输入切片数据进行推演。',
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            executiveSummary: {
              type: Type.STRING,
              description: '2-3句话的核心诊断总结，点明最关键的绩效拖累项与口径影响。',
            },
            caliberConflicts: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  title: { type: Type.STRING, description: '口径冲突点名称' },
                  impact: { type: Type.STRING, description: '对当前指标数值的具体偏差影响' },
                  resolution: { type: Type.STRING, description: '统一口径规则建议' },
                },
                required: ['title', 'impact', 'resolution'],
              },
            },
            rootCauseBiases: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  symptom: { type: Type.STRING, description: '表象问题' },
                  misconception: { type: Type.STRING, description: '常见误判或考核盲区' },
                  trueDriver: { type: Type.STRING, description: '真实底层根因驱动因素' },
                },
                required: ['symptom', 'misconception', 'trueDriver'],
              },
            },
            recommendedCapas: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  target: { type: Type.STRING, description: '改善对象（供应商/仓库/线路）' },
                  action: { type: Type.STRING, description: '具体CAPA整改动作' },
                  expectedLift: { type: Type.STRING, description: '下周期预期指标回升幅度' },
                  priority: { type: Type.STRING, description: '优先级：高 / 中 / 低' },
                },
                required: ['target', 'action', 'expectedLift', 'priority'],
              },
            },
          },
          required: ['executiveSummary', 'caliberConflicts', 'rootCauseBiases', 'recommendedCapas'],
        },
      },
    });

    const rawText = (response.text ?? '{}').trim();
    const parsed = JSON.parse(rawText);
    return res.json(parsed);
  } catch (err) {
    return handleGeminiError(err, res);
  }
});

app.post('/api/ai/chat', async (req, res) => {
  try {
    const ai = createGeminiClient();
    const { question, contextSummary, history } = req.body as {
      question: string;
      contextSummary: string;
      history?: Array<{ role: 'user' | 'model'; text: string }>;
    };

    if (!question || !question.trim()) {
      return res.status(400).json({ error: '请输入您想咨询的供应链绩效问题。' });
    }

    const historyBlock = (history ?? [])
      .slice(-6)
      .map((m) => `${m.role === 'user' ? '用户' : '顾问'}: ${m.text}`)
      .join('\n');

    const prompt = `【当前系统数据上下文】
${contextSummary}

${historyBlock ? `【历史对话】\n${historyBlock}\n` : ''}
【用户最新问题】
${question}`;

    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: prompt,
      config: {
        systemInstruction:
          '你是 MetricFlow SCM 供应链绩效罗盘的专家级顾问。请结合用户提供的当前系统切片数据上下文，用简洁、结构化、务实的简体中文解答指标公式、口径冲突、根因拆解及 CAPA 闭环管理问题。避免空洞套话，尽量引用上下文中的真实数值与供应商名称。',
      },
    });

    return res.json({ reply: response.text ?? '暂未生成回答，请重试。' });
  } catch (err) {
    return handleGeminiError(err, res);
  }
});

app.post('/api/python/run', async (req, res) => {
  const { code, payload } = req.body as {
    code?: string;
    payload?: Record<string, unknown>;
  };

  if (!code || typeof code !== 'string') {
    return res.status(400).json({ error: '缺少可执行的 Python 代码。' });
  }

  let pythonCmd: string;
  try {
    pythonCmd = await resolvePythonCommand();
  } catch (err) {
    return res.status(400).json({
      error: err instanceof Error ? err.message : '未找到可用的 Python 3 运行环境。',
    });
  }

  const runId = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const tmpDir = os.tmpdir();
  const pyFile = path.join(tmpDir, `metricflow_${runId}.py`);
  const inFile = path.join(tmpDir, `metricflow_in_${runId}.json`);
  const outFile = path.join(tmpDir, `metricflow_out_${runId}.json`);

  try {
    await fs.writeFile(pyFile, code, 'utf8');
    await fs.writeFile(inFile, JSON.stringify(payload ?? {}), 'utf8');

    const { stdout, stderr } = await execFileAsync(pythonCmd, [pyFile], {
      timeout: 6000,
      maxBuffer: 1024 * 1024,
      env: {
        ...process.env,
        PYTHONIOENCODING: 'utf-8',
        METRICFLOW_DATA_FILE: inFile,
        METRICFLOW_OUT_FILE: outFile,
        MPLBACKEND: 'Agg',
      },
    });

    let structuredResult: unknown = null;
    try {
      const outRaw = await fs.readFile(outFile, 'utf8');
      structuredResult = JSON.parse(outRaw);
    } catch {
      // Optional output file when user modifies script
    }

    return res.json({
      stdout: stdout || '',
      stderr: stderr || '',
      result: structuredResult,
    });
  } catch (err) {
    const e = err as { message?: string; stdout?: string; stderr?: string };
    return res.status(400).json({
      error: e.stderr || e.message || 'Python 脚本执行失败',
      stdout: e.stdout || '',
    });
  } finally {
    await Promise.allSettled([
      fs.unlink(pyFile),
      fs.unlink(inFile),
      fs.unlink(outFile),
    ]);
  }
});

async function startServer() {
  const PORT = Number(process.env.PORT) || 3000;

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const hmrDisabled = process.env.DISABLE_HMR === 'true';
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        allowedHosts: true,
        hmr: hmrDisabled ? false : undefined,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`MetricFlow SCM server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
