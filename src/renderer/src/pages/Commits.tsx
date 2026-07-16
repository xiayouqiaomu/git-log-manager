import React, { useEffect, useState, useCallback, useRef } from 'react';
import { Card, Input, Select, Button, Spin, Empty, message, Modal, Alert, Tag } from 'antd';
import { SearchOutlined, FileTextOutlined, CopyOutlined, SyncOutlined, ClearOutlined, BranchesOutlined } from '@ant-design/icons';
import dayjs from 'dayjs';
import relativeTime from 'dayjs/plugin/relativeTime';
import 'dayjs/locale/zh-cn';
import { renderMarkdown } from '../utils/markdown';

dayjs.extend(relativeTime);
dayjs.locale('zh-cn');

interface Commit {
  id: number;
  hash: string;
  short_hash: string;
  author_name: string;
  author_email: string;
  message: string;
  date: string;
  project_name: string;
  project_id: number;
  files_changed: number;
  insertions: number;
  deletions: number;
  is_merge: number;
  branch: string | null;
  project_current_branch?: string | null;
}

type TimeFilter = 'all' | 'today' | 'week' | 'month';
type AuthorFilter = 'all' | 'me';

/** Git 邮箱不区分大小写；统一规范化以兼容历史提交中的大小写或空白差异。 */
const normalizeEmail = (email: string) => email.trim().toLocaleLowerCase();

const PAGE_SIZE = 50;

// ======================== 报告算法 ========================

interface ClassifiedCommit {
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

interface ModuleGroup {
  moduleName: string;
  commits: ClassifiedCommit[];
  totalInsertions: number;
  totalDeletions: number;
}

interface BranchGroup {
  branchName: string;
  modules: ModuleGroup[];
  totalCommits: number;
  totalInsertions: number;
  totalDeletions: number;
  moduleMap: Map<string, ModuleGroup>;
}

interface ProjectReport {
  projectName: string;
  totalCommits: number;
  totalInsertions: number;
  totalDeletions: number;
  branches: BranchGroup[];
  // 兼容旧版（无分支数据时）
  modules: ModuleGroup[];
}

/** 从 commit message 中提取功能模块名称 */
function extractModuleName(message: string): string {
  // Pattern 1: feat(module): / fix(module): / refactor(module): 等 conventional commit
  const conventionalMatch = message.match(/^(?:feat|fix|refactor|perf|style|chore|docs|test|build|ci|revert)\((.+?)\):/i);
  if (conventionalMatch) return conventionalMatch[1];

  // Pattern 2: 【模块名】xxx / [模块名] xxx
  const bracketMatch = message.match(/[【\[](.+?)[】\]]/);
  if (bracketMatch) return bracketMatch[1];

  // Pattern 3: feat: 模块名 - xxx / fix: 模块名 - xxx
  const colonModuleMatch = message.match(/^(?:feat|fix|refactor|perf|style|chore|docs|test|build|ci):\s*(\S+?)\s*[-—]/i);
  if (colonModuleMatch) return colonModuleMatch[1];

  // Pattern 4: 模块名 - 描述 (首个短词作为模块名)
  const dashMatch = message.match(/^(\S{1,10})\s*[-—]/);
  if (dashMatch) return dashMatch[1];

  return '通用';
}

function getCommitBranch(commit: Pick<Commit, 'branch' | 'project_current_branch'>): string | undefined {
  const branch = commit.branch?.trim();
  if (branch && branch !== 'unknown') return branch;

  const currentBranch = commit.project_current_branch?.trim();
  if (currentBranch && currentBranch !== 'unknown') return currentBranch;

  return undefined;
}

function generateReportData(commits: Commit[]): ProjectReport[] {
  const projectMap = new Map<string, {
    totalCommits: number;
    totalInsertions: number;
    totalDeletions: number;
    branchMap: Map<string, BranchGroup>;
    moduleMap: Map<string, ModuleGroup>;
  }>();

  for (const commit of commits) {
    // 过滤 merge 提交
    if (commit.is_merge) continue;

    const projectName = commit.project_name || 'Unknown';
    if (!projectMap.has(projectName)) {
      projectMap.set(projectName, {
        totalCommits: 0,
        totalInsertions: 0,
        totalDeletions: 0,
        branchMap: new Map(),
        moduleMap: new Map(),
      });
    }

    const group = projectMap.get(projectName)!;
    group.totalCommits++;
    group.totalInsertions += commit.insertions;
    group.totalDeletions += commit.deletions;

    const branchName = getCommitBranch(commit) || '未关联分支';
    if (!group.branchMap.has(branchName)) {
      group.branchMap.set(branchName, {
        branchName,
        modules: [],
        totalCommits: 0,
        totalInsertions: 0,
        totalDeletions: 0,
        moduleMap: new Map(),
      });
    }
    const branchGroup = group.branchMap.get(branchName)!;
    branchGroup.totalCommits++;
    branchGroup.totalInsertions += commit.insertions;
    branchGroup.totalDeletions += commit.deletions;

    const moduleName = extractModuleName(commit.message);
    if (!branchGroup.moduleMap.has(moduleName)) {
      branchGroup.moduleMap.set(moduleName, {
        moduleName,
        commits: [],
        totalInsertions: 0,
        totalDeletions: 0,
      });
    }

    const mod = branchGroup.moduleMap.get(moduleName)!;
    mod.commits.push({
      hash: commit.hash,
      shortHash: commit.short_hash,
      author: commit.author_name,
      message: commit.message,
      date: commit.date,
      filesChanged: commit.files_changed,
      insertions: commit.insertions,
      deletions: commit.deletions,
      branch: getCommitBranch(commit),
    });
    mod.totalInsertions += commit.insertions;
    mod.totalDeletions += commit.deletions;

    // Also populate flat moduleMap for backward compatibility
    if (!group.moduleMap.has(moduleName)) {
      group.moduleMap.set(moduleName, {
        moduleName,
        commits: [],
        totalInsertions: 0,
        totalDeletions: 0,
      });
    }
    const flatMod = group.moduleMap.get(moduleName)!;
    flatMod.commits.push({
      hash: commit.hash,
      shortHash: commit.short_hash,
      author: commit.author_name,
      message: commit.message,
      date: commit.date,
      filesChanged: commit.files_changed,
      insertions: commit.insertions,
      deletions: commit.deletions,
      branch: getCommitBranch(commit),
    });
    flatMod.totalInsertions += commit.insertions;
    flatMod.totalDeletions += commit.deletions;
  }

  return Array.from(projectMap.entries())
    .sort((a, b) => b[1].totalCommits - a[1].totalCommits)
    .map(([projectName, data]) => ({
      projectName,
      totalCommits: data.totalCommits,
      totalInsertions: data.totalInsertions,
      totalDeletions: data.totalDeletions,
      branches: Array.from(data.branchMap.values())
        .sort((a, b) => b.totalCommits - a.totalCommits)
        .map(b => ({
          ...b,
          modules: Array.from(b.moduleMap.values())
            .sort((a, b) => b.commits.length - a.commits.length),
        })),
      modules: Array.from(data.moduleMap.values())
        .sort((a, b) => b.commits.length - a.commits.length),
    }));
}

/** 规则算法生成 Markdown 周报（降级路径） */
function renderReportToMarkdown(reports: ProjectReport[], dateRange: string): string {
  let md = '';
  for (const pr of reports) {
    md += `# ${pr.projectName}\n`;
    if (pr.branches && pr.branches.length > 0) {
      for (const b of pr.branches) {
        md += `## ${b.branchName}\n`;
        for (const m of b.modules) {
          const msgs = m.commits.map(c => {
            const msg = c.message.length > 40 ? c.message.slice(0, 40) + '…' : c.message;
            return msg;
          }).join('；');
          md += `${m.moduleName}：${msgs}\n`;
        }
        md += '\n';
      }
    } else {
      for (const m of pr.modules) {
        const msgs = m.commits.map(c => {
          const msg = c.message.length > 40 ? c.message.slice(0, 40) + '…' : c.message;
          return msg;
        }).join('；');
        md += `${m.moduleName}：${msgs}\n`;
      }
      md += '\n';
    }
  }
  return md.trim();
}

// ======================== Commits Page ========================

const Commits: React.FC = () => {
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [commits, setCommits] = useState<Commit[]>([]);
  const [projects, setProjects] = useState<any[]>([]);
  const [identities, setIdentities] = useState<{ name: string; email: string }[]>([]);
  const [searchText, setSearchText] = useState('');
  const [projectFilter, setProjectFilter] = useState<string>('all');
  const [timeFilter, setTimeFilter] = useState<TimeFilter>('week');
  const [authorFilter, setAuthorFilter] = useState<AuthorFilter>('all');
  const [branchFilter, setBranchFilter] = useState<string>('all');
  const [branchOptions, setBranchOptions] = useState<string[]>([]);

  // 分页
  const [offset, setOffset] = useState(0);
  const [hasMore, setHasMore] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);

  // 报告相关 state
  const [reportOpen, setReportOpen] = useState(false);
  const [renderedHtml, setRenderedHtml] = useState('');
  const [generating, setGenerating] = useState(false);
  const [degraded, setDegraded] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  // refs：流式累积 / session / 监听器清理 / 节流 / 降级所需上下文
  const markdownRef = useRef('');
  const sessionIdRef = useRef<string | null>(null);
  const unsubRef = useRef<Array<() => void>>([]);
  const rafRef = useRef<number | null>(null);
  const reportDataRef = useRef<ProjectReport[]>([]);
  const dateLabelRef = useRef('');

  // 流式渲染节流：setState 累积可高频，但 marked.parse + dangerouslySetInnerHTML 用 rAF 限频，避免每 token 掉帧
  const scheduleRender = (md: string) => {
    if (rafRef.current !== null) return; // 已有调度，合并到下一帧
    rafRef.current = requestAnimationFrame(() => {
      rafRef.current = null;
      setRenderedHtml(renderMarkdown(md));
    });
  };

  const isMe = useCallback((name: string, email: string) => {
    // 邮箱是 Git 身份的稳定标识。姓名可能因历史配置、大小写或空格变化而不同，
    // 不应导致已经导入的提交无法被重新识别。
    const authorEmail = normalizeEmail(email);
    return identities.some(identity => normalizeEmail(identity.email) === authorEmail);
  }, [identities]);

  const getTimeRange = (filter: TimeFilter): { startDate?: string; endDate?: string } => {
    if (filter === 'today') {
      return { startDate: dayjs().startOf('day').format('YYYY-MM-DD HH:mm:ss') };
    }
    if (filter === 'week') {
      return { startDate: dayjs().startOf('week').format('YYYY-MM-DD HH:mm:ss') };
    }
    if (filter === 'month') {
      return { startDate: dayjs().startOf('month').format('YYYY-MM-DD HH:mm:ss') };
    }
    return {};
  };

  const loadData = async () => {
    try {
      setLoading(true);
      const api = window.electronAPI;
      if (!api) return;

      const [projectsData, ids] = await Promise.all([
        api.projectList() as Promise<any[]>,
        api.dbQuery('SELECT name, email FROM identities WHERE is_active = 1') as Promise<{ name: string; email: string }[]>,
      ]);
      setProjects(projectsData);
      setIdentities(ids);
    } catch (err) {
      console.error('加载数据失败:', err);
      message.error('加载失败');
    } finally {
      setLoading(false);
    }
  };

  /** 构建带筛选条件的 SQL（复用 initial load 和 load more） */
  const buildSQL = useCallback((): { sql: string; params: any[] } => {
    let sql = `SELECT c.*, p.name as project_name, p.current_branch as project_current_branch FROM commits c JOIN projects p ON c.project_id = p.id WHERE 1=1`;
    const params: any[] = [];

    const range = getTimeRange(timeFilter);
    if (range.startDate) {
      sql += ' AND c.date >= ?';
      params.push(range.startDate);
    }
    if (projectFilter !== 'all') {
      sql += ' AND p.name = ?';
      params.push(projectFilter);
    }
    if (authorFilter === 'me') {
      // 没有身份时不应回退为显示全部提交。
      if (identities.length === 0) {
        sql += ' AND 1 = 0';
      } else {
        const conditions = identities.map(() => 'LOWER(TRIM(c.author_email)) = ?').join(' OR ');
        sql += ` AND (${conditions})`;
        identities.forEach(identity => params.push(normalizeEmail(identity.email)));
      }
    }
    if (searchText) {
      sql += ' AND c.message LIKE ?';
      params.push(`%${searchText}%`);
    }
    if (branchFilter !== 'all') {
      sql += ` AND COALESCE(NULLIF(trim(c.branch), ''), NULLIF(trim(p.current_branch), '')) = ?`;
      params.push(branchFilter);
    }

    return { sql, params };
  }, [timeFilter, projectFilter, authorFilter, branchFilter, searchText, identities]);

  const loadCommits = useCallback(async () => {
    try {
      const api = window.electronAPI;
      if (!api) return;

      const { sql, params } = buildSQL();
      const paginatedSQL = sql + ' ORDER BY c.date DESC LIMIT ? OFFSET 0';
      params.push(PAGE_SIZE);
      const data = await api.dbQuery(paginatedSQL, params) as Commit[];
      setCommits(data);
      setOffset(data.length);
      setHasMore(data.length === PAGE_SIZE);

      // 提取所有分支选项
      const branchResult = await api.dbQuery(
        `SELECT DISTINCT COALESCE(NULLIF(trim(c.branch), ''), NULLIF(trim(p.current_branch), '')) AS branch
         FROM commits c JOIN projects p ON c.project_id = p.id
         WHERE COALESCE(NULLIF(trim(c.branch), ''), NULLIF(trim(p.current_branch), '')) IS NOT NULL
         ORDER BY branch`
      ) as { branch: string }[];
      setBranchOptions(branchResult.map(r => r.branch));
    } catch (err) {
      console.error('加载提交记录失败:', err);
      message.error('加载提交记录失败');
    }
  }, [buildSQL]);

  useEffect(() => {
    loadData();
  }, []);

  useEffect(() => {
    loadCommits();
  }, [loadCommits]);

  // 组件卸载时清理：取消 AI session + 移除监听器 + 取消 rAF（切页面不泄漏、不继续烧 token）
  useEffect(() => {
    return () => {
      if (sessionIdRef.current) {
        window.electronAPI?.reportCancel(sessionIdRef.current);
        sessionIdRef.current = null;
      }
      unsubRef.current.forEach(u => u());
      unsubRef.current = [];
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    };
  }, []);

  const handleSyncProjects = async () => {
    try {
      setSyncing(true);
      const results = await window.electronAPI?.syncAllProjects() as { projectId: number; count: number }[];
      const totalNew = results?.reduce((s, r) => s + r.count, 0) || 0;
      // 同步也会回填历史提交的分支信息，即使没有新增提交也要刷新列表。
      await loadCommits();
      if (totalNew > 0) {
        message.success(`同步完成，新增 ${totalNew} 条提交记录`);
      } else {
        message.info('没有新的提交记录');
      }
    } catch (err) {
      console.error('同步失败:', err);
      message.error('同步失败');
    } finally {
      setSyncing(false);
    }
  };

  const handleLoadMore = async () => {
    setLoadingMore(true);
    try {
      const api = window.electronAPI;
      if (!api) return;

      const { sql, params } = buildSQL();
      const paginatedSQL = sql + ' ORDER BY c.date DESC LIMIT ? OFFSET ?';
      params.push(PAGE_SIZE, offset);
      const data = await api.dbQuery(paginatedSQL, params) as Commit[];
      setCommits(prev => [...prev, ...data]);
      const newOffset = offset + data.length;
      setOffset(newOffset);
      setHasMore(data.length === PAGE_SIZE);
    } catch (err) {
      console.error('加载更多失败:', err);
      message.error('加载失败');
    } finally {
      setLoadingMore(false);
    }
  };

  // 筛选条件状态
  const hasActiveFilters = projectFilter !== 'all' || timeFilter !== 'all' || authorFilter !== 'all' || searchText !== '' || branchFilter !== 'all';

  const activeFilters = [
    projectFilter !== 'all' && { label: `项目: ${projectFilter}`, onClear: () => setProjectFilter('all') },
    branchFilter !== 'all' && { label: `分支: ${branchFilter}`, onClear: () => setBranchFilter('all') },
    timeFilter !== 'all' && { label: timeFilter === 'today' ? '今天' : timeFilter === 'week' ? '本周' : '本月', onClear: () => setTimeFilter('all') },
    authorFilter !== 'all' && { label: '仅本人', onClear: () => setAuthorFilter('all') },
    searchText && { label: `关键词: ${searchText}`, onClear: () => setSearchText('') },
  ].filter(Boolean) as { label: string; onClear: () => void }[];

  const clearAllFilters = () => {
    setProjectFilter('all');
    setBranchFilter('all');
    setTimeFilter('all');
    setAuthorFilter('all');
    setSearchText('');
  };

  const timeFilterLabel = (f: TimeFilter) => {
    if (f === 'today') return '今天';
    if (f === 'week') return '本周';
    if (f === 'month') return '本月';
    return '全部时间';
  };

  // 降级到规则算法（无 key / AI 失败时）
  const degrade = (reason?: string) => {
    const md = renderReportToMarkdown(reportDataRef.current, dateLabelRef.current);
    markdownRef.current = md;
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    setRenderedHtml(renderMarkdown(md));
    setDegraded(true);
    setGenerating(false);
    if (reason) setErrorMsg(reason);
  };

  const handleGenerateReport = async () => {
    if (commits.length === 0) {
      message.warning('当前没有可生成的提交记录');
      return;
    }

    const range = getTimeRange(timeFilter);
    const dateLabel = range.startDate
      ? `${dayjs(range.startDate).format('YYYY-MM-DD')} - ${dayjs().format('YYYY-MM-DD')}`
      : '全部时间';

    const reportData = generateReportData(commits);
    reportDataRef.current = reportData;
    dateLabelRef.current = dateLabel;
    markdownRef.current = '';

    // 清理上一次的 session / 监听器 / rAF（并发保护：新触发前先 cancel 旧 session）
    if (sessionIdRef.current) {
      window.electronAPI?.reportCancel(sessionIdRef.current);
      sessionIdRef.current = null;
    }
    unsubRef.current.forEach(u => u());
    unsubRef.current = [];
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }

    setReportOpen(true);
    setGenerating(true);
    setDegraded(false);
    setErrorMsg('');
    setRenderedHtml('');

    const api = window.electronAPI;
    if (!api) return;

    // commit 列表仍走规则提取（generateReportData），只让 AI 做归纳润色
    const res = await api.reportGenerate(reportData, dateLabel);
    if (!res.ok) {
      // 无 key / 未启用 / 不可恢复错误 → renderer 本地降级
      if (res.reason === 'NO_API_KEY') {
        degrade('未配置 AI，已用规则算法生成（可在设置中启用 AI 增强）');
      } else {
        degrade(`AI 生成失败（${res.message || '未知错误'}），已降级为规则算法`);
      }
      return;
    }

    sessionIdRef.current = res.sessionId ?? null;

    // 注册流式回调（每个 on* 返回 unsubscribe，关闭/卸载时清理）
    // 注意：回调里校验 sessionId，忽略旧 session 残留的 in-flight chunk（用户连点生成时的并发保护）
    unsubRef.current = [
      api.onReportStreamChunk(({ sessionId, text }) => {
        if (sessionId !== sessionIdRef.current) return;
        markdownRef.current += text;
        scheduleRender(markdownRef.current);
      }),
      api.onReportStreamEnd(({ sessionId, fullMarkdown }) => {
        if (sessionId !== sessionIdRef.current) return;
        // 用 main 端完整版覆盖累积值，防丢字
        markdownRef.current = fullMarkdown;
        if (rafRef.current !== null) {
          cancelAnimationFrame(rafRef.current);
          rafRef.current = null;
        }
        setRenderedHtml(renderMarkdown(fullMarkdown));
        setGenerating(false);
      }),
      api.onReportStreamError(({ sessionId, message: msg }) => {
        if (sessionId !== sessionIdRef.current) return;
        degrade(`AI 出错（${msg}），已降级为规则算法`);
      }),
    ];
  };

  const handleCloseReport = () => {
    // 生成中关 Modal：取消 AI（不继续烧 token）+ 移除监听器
    if (sessionIdRef.current) {
      window.electronAPI?.reportCancel(sessionIdRef.current);
      sessionIdRef.current = null;
    }
    unsubRef.current.forEach(u => u());
    unsubRef.current = [];
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    setGenerating(false);
    setReportOpen(false);
  };

  const handleCopyReport = async () => {
    try {
      const md = markdownRef.current;
      const html = renderMarkdown(md);
      const htmlBlob = new Blob([html], { type: 'text/html' });
      const textBlob = new Blob([md], { type: 'text/plain' });
      const clipboardItem = new ClipboardItem({
        'text/html': htmlBlob,
        'text/plain': textBlob,
      });
      await navigator.clipboard.write([clipboardItem]);
      message.success('报告已复制到剪贴板');
    } catch {
      try {
        await navigator.clipboard.writeText(markdownRef.current);
        message.success('报告已复制（Markdown 格式）');
      } catch {
        message.error('复制失败，请重试');
      }
    }
  };

  return (
    <div style={{ padding: '28px 32px', overflow: 'auto', height: '100%' }}>
      <div style={{ marginBottom: '24px', display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end' }}>
        <div>
          <h1 style={{ fontSize: '22px', fontWeight: 700, margin: 0, marginBottom: '4px' }}>提交记录</h1>
          <p style={{ fontSize: '14px', color: 'var(--color-text-secondary)', margin: 0 }}>
            浏览和管理所有项目的 Git 提交历史
          </p>
        </div>
        <div style={{ display: 'flex', gap: '8px' }}>
          <Button
            icon={<SyncOutlined spin={syncing} />}
            onClick={handleSyncProjects}
            loading={syncing}
          >
            刷新数据
          </Button>
          <Button
            type="primary"
            icon={<FileTextOutlined />}
            onClick={handleGenerateReport}
            disabled={generating}
          >
            生成报告
          </Button>
        </div>
      </div>

      {/* Filter Bar */}
      <Card
        styles={{ body: { padding: '12px 16px' } }}
        style={{ marginBottom: '16px', borderRadius: '10px', border: '1px solid var(--color-border)' }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flexWrap: 'wrap' }}>
          <Select
            value={projectFilter}
            onChange={setProjectFilter}
            style={{ minWidth: 140 }}
            options={[
              { value: 'all', label: '全部项目' },
              ...projects.map(p => ({ value: p.name, label: p.name })),
            ]}
          />
          <Select
            value={timeFilter}
            onChange={(v) => setTimeFilter(v)}
            style={{ minWidth: 120 }}
            options={[
              { value: 'all', label: '全部时间' },
              { value: 'today', label: '今天' },
              { value: 'week', label: '本周' },
              { value: 'month', label: '本月' },
            ]}
          />
          <Select
            value={authorFilter}
            onChange={(v) => setAuthorFilter(v)}
            style={{ minWidth: 120 }}
            options={[
              { value: 'all', label: '全部作者' },
              { value: 'me', label: '仅本人' },
            ]}
          />
          <Select
            value={branchFilter}
            onChange={(v) => setBranchFilter(v)}
            style={{ minWidth: 140 }}
            options={[
              { value: 'all', label: '全部分支' },
              ...branchOptions.map(b => ({ value: b, label: b })),
            ]}
            showSearch
            filterOption={(input, option) =>
              (option?.label as string)?.toLowerCase().includes(input.toLowerCase())
            }
          />
          <Input
            placeholder="搜索 commit message..."
            prefix={<SearchOutlined />}
            value={searchText}
            onChange={e => setSearchText(e.target.value)}
            style={{ flex: 1, minWidth: 200 }}
            allowClear
          />
          {hasActiveFilters && (
            <Button
              size="small"
              icon={<ClearOutlined />}
              onClick={clearAllFilters}
              style={{ whiteSpace: 'nowrap' }}
            >
              清除筛选
            </Button>
          )}
        </div>
        {/* 活跃筛选标签 */}
        {hasActiveFilters && (
          <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', marginTop: '10px' }}>
            {activeFilters.map(f => (
              <Tag key={f.label} closable onClose={f.onClear} style={{ margin: 0 }}>
                {f.label}
              </Tag>
            ))}
          </div>
        )}
      </Card>

      {/* Result count */}
      <div style={{ marginBottom: '12px', fontSize: '13px', color: 'var(--color-text-secondary)', textAlign: 'right' }}>
        共 {commits.length} 条记录{hasMore ? '+' : ''}
      </div>

      {/* Commit List */}
      <Card
        style={{ borderRadius: '10px', border: '1px solid var(--color-border)' }}
        styles={{ body: { padding: '16px' } }}
      >
        {loading ? (
          <div style={{ display: 'flex', justifyContent: 'center', padding: '40px' }}><Spin size="large" /></div>
        ) : commits.length === 0 ? (
          <div>
            <Empty description="暂无提交记录" style={{ padding: '40px 0' }} />
            {hasActiveFilters && (
              <div style={{ textAlign: 'center', padding: '0 0 20px' }}>
                <div style={{ fontSize: '13px', color: 'var(--color-text-secondary)', marginBottom: 12 }}>
                  当前筛选条件未匹配到任何记录
                </div>
                <Button size="small" onClick={clearAllFilters}>清除所有筛选</Button>
              </div>
            )}
          </div>
        ) : (
          <div>
            {commits.map((commit) => (
              <CommitCard key={commit.id} commit={commit} mine={isMe(commit.author_name, commit.author_email)} />
            ))}
          </div>
        )}
      </Card>

      {/* 加载更多 */}
      {hasMore && commits.length > 0 && !loading && (
        <div style={{ textAlign: 'center', marginTop: '16px' }}>
          <Button onClick={handleLoadMore} loading={loadingMore} block>
            加载更多（已显示 {commits.length} 条）
          </Button>
        </div>
      )}

      {/* Report Modal */}
      <Modal
        open={reportOpen}
        onCancel={handleCloseReport}
        title={`提交报告${generating ? '（生成中...）' : degraded ? '（规则算法 · 已降级）' : ''}`}
        width={800}
        footer={
          <div style={{ display: 'flex', justifyContent: 'space-between' }}>
            <Button onClick={handleCloseReport}>关闭</Button>
            <Button
              type="primary"
              icon={<CopyOutlined />}
              onClick={handleCopyReport}
              disabled={generating || !markdownRef.current}
            >
              复制报告
            </Button>
          </div>
        }
      >
        {errorMsg && (
          <Alert type={degraded ? 'warning' : 'error'} message={errorMsg} style={{ marginBottom: 12 }} showIcon />
        )}
        <div
          style={{
            maxHeight: '500px',
            overflow: 'auto',
            padding: '12px',
            background: 'var(--color-bg)',
            borderRadius: '8px',
            border: '1px solid var(--color-border)',
            wordBreak: 'break-word',
            overflowWrap: 'break-word',
          }}
          dangerouslySetInnerHTML={{ __html: renderedHtml }}
        />
      </Modal>
    </div>
  );
};

interface CommitCardProps {
  commit: Commit;
  mine: boolean;
}

const CommitCard: React.FC<CommitCardProps> = ({ commit, mine }) => {
  const [hovering, setHovering] = useState(false);
  const branchName = getCommitBranch(commit);

  const handleCardClick = async () => {
    try {
      await navigator.clipboard.writeText(commit.message);
      message.success('提交信息已复制');
    } catch {
      message.error('复制失败');
    }
  };

  return (
    <div
      onClick={handleCardClick}
      onMouseEnter={() => setHovering(true)}
      onMouseLeave={() => setHovering(false)}
      title="点击复制提交信息"
      style={{
        padding: '14px 16px',
        border: `1px solid ${hovering ? 'var(--color-primary)' : 'var(--color-border-light)'}`,
        borderRadius: '8px',
        marginBottom: '8px',
        background: hovering ? 'var(--color-primary-50)' : 'transparent',
        cursor: 'pointer',
        transition: 'all 0.15s ease',
      }}
    >
      <div style={{ display: 'flex', alignItems: 'flex-start', gap: '12px' }}>
        <div
          style={{
            width: '32px',
            height: '32px',
            borderRadius: '50%',
            background: mine ? 'var(--color-primary-100)' : 'var(--color-bg-tertiary)',
            color: mine ? 'var(--color-primary)' : 'var(--color-text-secondary)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            fontSize: '14px',
            fontWeight: 600,
            flexShrink: 0,
          }}
        >
          {commit.author_name?.charAt(0) || '?'}
        </div>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '4px', flexWrap: 'wrap' }}>
            <span style={{ fontSize: '13px', fontWeight: 600, color: 'var(--color-text)' }}>{commit.author_name}</span>
            {mine && (
              <span
                style={{
                  display: 'inline-flex',
                  padding: '1px 8px',
                  borderRadius: '4px',
                  fontSize: '11px',
                  fontWeight: 600,
                  background: 'var(--color-me-tag-bg)',
                  color: 'var(--color-me-tag-text)',
                }}
              >
                我
              </span>
            )}
            <span
              style={{
                fontSize: '12px',
                color: 'var(--color-text-secondary)',
                background: 'var(--color-bg-tertiary)',
                padding: '1px 8px',
                borderRadius: '4px',
              }}
            >
              {commit.project_name}
            </span>
            {branchName && (
              <span
                style={{
                  fontSize: '11px',
                  color: 'var(--color-primary)',
                  background: 'var(--color-primary-50)',
                  padding: '1px 6px',
                  borderRadius: '4px',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '3px',
                }}
              >
                <BranchesOutlined style={{ fontSize: '10px' }} />
                {branchName}
              </span>
            )}
            <span style={{ marginLeft: 'auto', fontSize: '12px', color: 'var(--color-text-tertiary)', whiteSpace: 'nowrap', display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
              {hovering && (
                <span style={{ color: 'var(--color-primary)', fontSize: '11px', display: 'inline-flex', alignItems: 'center', gap: '3px' }}>
                  <CopyOutlined />复制
                </span>
              )}
              {dayjs(commit.date).fromNow()}
            </span>
          </div>
          <div style={{ fontSize: '14px', color: 'var(--color-text)', lineHeight: 1.5, marginBottom: '4px', wordBreak: 'break-word' }}>
            {commit.message}
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px', fontSize: '12px', color: 'var(--color-text-tertiary)' }}>
            <span style={{ fontFamily: 'var(--font-mono)', fontSize: '11px', background: 'var(--color-bg-tertiary)', padding: '1px 6px', borderRadius: '4px' }}>
              {commit.short_hash}
            </span>
            <span>📄 {commit.files_changed || 0} 个文件</span>
            {commit.insertions > 0 && <span style={{ color: 'var(--color-success)' }}>+{commit.insertions}</span>}
            {commit.deletions > 0 && <span style={{ color: 'var(--color-error)' }}>−{commit.deletions}</span>}
          </div>
        </div>
      </div>
    </div>
  );
};

export default Commits;
