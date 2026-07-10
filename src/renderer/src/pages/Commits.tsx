import React, { useEffect, useState, useCallback, useRef } from 'react';
import { Card, Input, Select, Button, Spin, Empty, message, Modal } from 'antd';
import { SearchOutlined, FileTextOutlined, CopyOutlined, SyncOutlined } from '@ant-design/icons';
import dayjs from 'dayjs';
import relativeTime from 'dayjs/plugin/relativeTime';
import 'dayjs/locale/zh-cn';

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
}

type TimeFilter = 'all' | 'today' | 'week' | 'month';
type AuthorFilter = 'all' | 'me';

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
}

interface ModuleGroup {
  moduleName: string;
  commits: ClassifiedCommit[];
  totalInsertions: number;
  totalDeletions: number;
}

interface ProjectReport {
  projectName: string;
  totalCommits: number;
  totalInsertions: number;
  totalDeletions: number;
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

function generateReportData(commits: Commit[]): ProjectReport[] {
  const projectMap = new Map<string, {
    totalCommits: number;
    totalInsertions: number;
    totalDeletions: number;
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
        moduleMap: new Map(),
      });
    }

    const group = projectMap.get(projectName)!;
    group.totalCommits++;
    group.totalInsertions += commit.insertions;
    group.totalDeletions += commit.deletions;

    const moduleName = extractModuleName(commit.message);
    if (!group.moduleMap.has(moduleName)) {
      group.moduleMap.set(moduleName, {
        moduleName,
        commits: [],
        totalInsertions: 0,
        totalDeletions: 0,
      });
    }

    const mod = group.moduleMap.get(moduleName)!;
    mod.commits.push({
      hash: commit.hash,
      shortHash: commit.short_hash,
      author: commit.author_name,
      message: commit.message,
      date: commit.date,
      filesChanged: commit.files_changed,
      insertions: commit.insertions,
      deletions: commit.deletions,
    });
    mod.totalInsertions += commit.insertions;
    mod.totalDeletions += commit.deletions;
  }

  // Sort by total commits desc
  return Array.from(projectMap.entries())
    .sort((a, b) => b[1].totalCommits - a[1].totalCommits)
    .map(([projectName, data]) => ({
      projectName,
      totalCommits: data.totalCommits,
      totalInsertions: data.totalInsertions,
      totalDeletions: data.totalDeletions,
      modules: Array.from(data.moduleMap.values())
        .sort((a, b) => b.commits.length - a.commits.length),
    }));
}

function renderReportToHtml(reports: ProjectReport[], dateRange: string): string {
  const totalCommits = reports.reduce((s, r) => s + r.totalCommits, 0);

  let html = `<div style="font-family: -apple-system, 'Microsoft YaHei', sans-serif; max-width: 700px; line-height: 1.8; color: #2D2420;">`;

  // Simple header
  html += `<p style="color: #6B5E55; font-size: 13px; margin-bottom: 16px;">报告区间: ${dateRange} | 共 ${totalCommits} 次提交</p>`;

  for (const pr of reports) {
    html += `<h2 style="font-size: 15px; margin: 16px 0 6px; font-weight: 700;">${escapeHtml(pr.projectName)}</h2>`;

    for (const mod of pr.modules) {
      const msgs = mod.commits.map(c => {
        const msg = c.message.length > 40 ? c.message.substring(0, 40) + '…' : c.message;
        return escapeHtml(msg);
      }).join('、');

      html += `<p style="margin: 2px 0; padding-left: 8px; font-size: 13px;">${escapeHtml(mod.moduleName)}（${mod.commits.length} 条）：${msgs}</p>`;
    }
  }

  html += `<hr style="border: none; border-top: 1px solid #DDD6C4; margin: 20px 0 8px;">`;
  html += `<p style="color: #8C7E74; font-size: 11px; text-align: center;">由 码记 自动生成</p>`;
  html += `</div>`;

  return html;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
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
  const [reportOpen, setReportOpen] = useState(false);
  const [reportHtml, setReportHtml] = useState('');
  const reportRef = useRef<HTMLDivElement>(null);

  const isMe = useCallback((name: string, email: string) => {
    return identities.some(i => i.name === name && i.email === email);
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

  const loadCommits = useCallback(async () => {
    try {
      const api = window.electronAPI;
      if (!api) return;

      let sql = `SELECT c.*, p.name as project_name FROM commits c JOIN projects p ON c.project_id = p.id WHERE 1=1`;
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
      if (authorFilter === 'me' && identities.length > 0) {
        const conditions = identities.map(() => '(c.author_name = ? AND c.author_email = ?)').join(' OR ');
        sql += ` AND (${conditions})`;
        identities.forEach(i => { params.push(i.name, i.email); });
      }
      if (searchText) {
        sql += ' AND c.message LIKE ?';
        params.push(`%${searchText}%`);
      }

      sql += ' ORDER BY c.date DESC LIMIT 200';
      const data = await api.dbQuery(sql, params) as Commit[];
      setCommits(data);
    } catch (err) {
      console.error('加载提交记录失败:', err);
      message.error('加载提交记录失败');
    }
  }, [timeFilter, projectFilter, authorFilter, searchText, identities]);

  useEffect(() => {
    loadData();
  }, []);

  useEffect(() => {
    loadCommits();
  }, [loadCommits]);

  const handleSyncProjects = async () => {
    try {
      setSyncing(true);
      const results = await window.electronAPI?.syncAllProjects() as { projectId: number; count: number }[];
      const totalNew = results?.reduce((s, r) => s + r.count, 0) || 0;
      if (totalNew > 0) {
        message.success(`同步完成，新增 ${totalNew} 条提交记录`);
        loadCommits();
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

  const handleGenerateReport = () => {
    if (commits.length === 0) {
      message.warning('当前没有可生成的提交记录');
      return;
    }

    const range = getTimeRange(timeFilter);
    const dateLabel = range.startDate
      ? `${dayjs(range.startDate).format('YYYY-MM-DD')} - ${dayjs().format('YYYY-MM-DD')}`
      : '全部时间';

    const reportData = generateReportData(commits);
    const html = renderReportToHtml(reportData, dateLabel);
    setReportHtml(html);
    setReportOpen(true);
  };

  const handleCopyReport = async () => {
    try {
      // 生成纯文本版本（保留换行）
      const plainText = reportHtml
        .replace(/<h2[^>]*>/g, '\n')
        .replace(/<\/h2>/g, '\n')
        .replace(/<p[^>]*>/g, '')
        .replace(/<\/p>/g, '\n')
        .replace(/<hr[^>]*>/g, '\n---\n')
        .replace(/<br\s*\/?>/gi, '\n')
        .replace(/<[^>]+>/g, '')
        .replace(/\n{3,}/g, '\n\n')
        .trim();

      const htmlBlob = new Blob([reportHtml], { type: 'text/html' });
      const textBlob = new Blob([plainText], { type: 'text/plain' });
      const clipboardItem = new ClipboardItem({
        'text/html': htmlBlob,
        'text/plain': textBlob,
      });
      await navigator.clipboard.write([clipboardItem]);
      message.success('报告已复制到剪贴板');
    } catch {
      try {
        await navigator.clipboard.writeText(reportHtml);
        message.success('报告已复制（HTML格式）');
      } catch {
        message.error('复制失败，请重试');
      }
    }
  };

  const range = getTimeRange(timeFilter);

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
          <Input
            placeholder="搜索 commit message..."
            prefix={<SearchOutlined />}
            value={searchText}
            onChange={e => setSearchText(e.target.value)}
            style={{ flex: 1, minWidth: 200 }}
            allowClear
          />
        </div>
      </Card>

      {/* Result count */}
      <div style={{ marginBottom: '12px', fontSize: '13px', color: 'var(--color-text-secondary)', textAlign: 'right' }}>
        共 {commits.length} 条记录
      </div>

      {/* Commit List */}
      <Card
        style={{ borderRadius: '10px', border: '1px solid var(--color-border)' }}
        styles={{ body: { padding: '16px' } }}
      >
        {loading ? (
          <div style={{ display: 'flex', justifyContent: 'center', padding: '40px' }}><Spin size="large" /></div>
        ) : commits.length === 0 ? (
          <Empty description="暂无提交记录" style={{ padding: '40px 0' }} />
        ) : (
          <div>
            {commits.map((commit) => (
              <CommitCard key={commit.id} commit={commit} mine={isMe(commit.author_name, commit.author_email)} />
            ))}
          </div>
        )}
      </Card>

      {/* Report Modal */}
      <Modal
        open={reportOpen}
        onCancel={() => setReportOpen(false)}
        title="提交报告"
        width={800}
        footer={
          <div style={{ display: 'flex', justifyContent: 'space-between' }}>
            <Button onClick={() => setReportOpen(false)}>关闭</Button>
            <Button
              type="primary"
              icon={<CopyOutlined />}
              onClick={handleCopyReport}
            >
              一键复制富文本
            </Button>
          </div>
        }
      >
        <div
          ref={reportRef}
          style={{
            maxHeight: '500px',
            overflow: 'auto',
            padding: '12px',
            background: '#F5F0E8',
            borderRadius: '8px',
            border: '1px solid var(--color-border)',
          }}
          dangerouslySetInnerHTML={{ __html: reportHtml }}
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
  return (
    <div
      style={{
        padding: '14px 16px',
        border: '1px solid var(--color-border-light)',
        borderRadius: '8px',
        marginBottom: '8px',
        background: 'transparent',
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
            <span style={{ marginLeft: 'auto', fontSize: '12px', color: 'var(--color-text-tertiary)', whiteSpace: 'nowrap' }}>
              {dayjs(commit.date).fromNow()}
            </span>
          </div>
          <div style={{ fontSize: '14px', color: 'var(--color-text)', marginBottom: '4px', lineHeight: 1.5 }}>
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
