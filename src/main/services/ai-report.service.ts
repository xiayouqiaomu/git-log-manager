import OpenAI from 'openai';

// main 端类型定义（与 renderer 端 Commits.tsx 的定义结构一致，IPC 传 JSON 兼容）
export interface ClassifiedCommit {
  hash: string;
  shortHash: string;
  author: string;
  message: string;
  date: string;
  filesChanged: number;
  insertions: number;
  deletions: number;
  branch?: string;
}

export interface ModuleGroup {
  moduleName: string;
  commits: ClassifiedCommit[];
  totalInsertions: number;
  totalDeletions: number;
}
export interface BranchGroup {
  branchName: string;
  modules: ModuleGroup[];
  totalCommits: number;
  totalInsertions: number;
  totalDeletions: number;
  moduleMap: Map<string, ModuleGroup>;
}

export interface ProjectReport {
  projectName: string;
  totalCommits: number;
  totalInsertions: number;
  totalDeletions: number;
  branches: BranchGroup[];
  // 兼容旧版（无分支数据时）
  modules: ModuleGroup[];
}

export interface AiConfig {
  enabled: boolean;
  apiKey: string;
  baseURL: string;
  model: string;
}

export class NoApiKeyError extends Error {
  constructor() {
    super('NO_API_KEY');
    this.name = 'NoApiKeyError';
  }
}

// session 管理（支持取消）
const sessions = new Map<string, AbortController>();

export function cancelReport(sessionId: string): void {
  const ctrl = sessions.get(sessionId);
  if (ctrl) {
    ctrl.abort();
    sessions.delete(sessionId);
  }
}

function buildPrompt(reports: ProjectReport[], dateLabel: string): { system: string; user: string } {
  const lines: string[] = [];
  for (const pr of reports) {
    lines.push(`# ${pr.projectName}`);
    if (pr.branches && pr.branches.length > 0) {
      for (const b of pr.branches) {
        lines.push(`## ${b.branchName}`);
        for (const m of b.modules) {
          const msgs = m.commits.map(c => {
            const msg = c.message.length > 40 ? c.message.slice(0, 40) + '…' : c.message;
            return msg;
          }).join('；');
          lines.push(`${m.moduleName}：${msgs}`);
        }
      }
    } else {
      for (const m of pr.modules) {
        const msgs = m.commits.map(c => {
          const msg = c.message.length > 40 ? c.message.slice(0, 40) + '…' : c.message;
          return msg;
        }).join('；');
        lines.push(`${m.moduleName}：${msgs}`);
      }
    }
  }
  const user = `以下是 ${dateLabel} 区间内的提交记录（已按项目/分支/模块归类）。请生成一份工作周报，要求：
` +
    `1. 按项目分一级标题（# 项目名），分支分二级标题（## 分支名）
` +
    `2. 每个分支下按模块输出，格式为"模块名：描述1；描述2；描述3"（同一模块的多条 commit 合并为一行，用分号分隔）
` +
    `3. 合并相似 commit，润色措辞，不要照抄原文，不要编造未提及的内容
` +
    `4. 只输出 Markdown 正文，不要任何解释

${lines.join('\n')}`;
  const system = '你是工作周报整理助手。输入是已归类的 git commit 列表，输出是简洁的中文工作周报。格式：# 项目名 / ## 分支名 / 模块名：描述（分号分隔）。不要编造未提及的内容。';
  return { system, user };
}

interface GenerateArgs {
  sessionId: string;
  reports: ProjectReport[];
  dateLabel: string;
  config: { apiKey: string; baseURL?: string; model: string };
  onChunk: (text: string) => void;
}

export async function generateReportStream(args: GenerateArgs): Promise<string> {
  const { sessionId, reports, dateLabel, config, onChunk } = args;
  if (!config.apiKey) throw new NoApiKeyError();

  const ctrl = new AbortController();
  sessions.set(sessionId, ctrl);
  // 首字节 30s 超时 + 外部 cancel 合并
  const timeoutSignal = AbortSignal.timeout(30_000);
  const combined = AbortSignal.any([ctrl.signal, timeoutSignal]);

  const client = new OpenAI({
    apiKey: config.apiKey,
    ...(config.baseURL ? { baseURL: config.baseURL } : {}),
  });
  const { system, user } = buildPrompt(reports, dateLabel);

  let full = '';
  try {
    const stream = await client.chat.completions.create({
      model: config.model,
      messages: [
        { role: 'system', content: system },
        { role: 'user', content: user },
      ],
      stream: true,
    }, { signal: combined });

    for await (const chunk of stream) {
      const delta = chunk.choices?.[0]?.delta?.content ?? '';
      if (delta) {
        full += delta;
        onChunk(delta);
      }
    }
    return full;
  } finally {
    sessions.delete(sessionId);
  }
}
