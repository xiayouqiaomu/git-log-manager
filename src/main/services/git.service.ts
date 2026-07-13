import git from 'simple-git';
import * as path from 'path';
import * as fs from 'fs';
import { addProject, getProjectByPath, listProjects, getProjectById, getDatabase } from './db.service';

export interface ProjectInfo {
  name: string;
  path: string;
  remoteUrl?: string;
}

export interface CommitFileInfo {
  filePath: string;
  status: string;
  additions: number;
  deletions: number;
}

export interface CommitInfo {
  hash: string;
  shortHash: string;
  authorName: string;
  authorEmail: string;
  message: string;
  date: string;
  isMerge: boolean;
  filesChanged: number;
  insertions: number;
  deletions: number;
  branch?: string;
  files?: CommitFileInfo[];
}

export function isGitRepository(dirPath: string): boolean {
  return fs.existsSync(path.join(dirPath, '.git'));
}

export function scanDirectory(dirPath: string): ProjectInfo[] {
  const results: ProjectInfo[] = [];

  try {
    const entries = fs.readdirSync(dirPath, { withFileTypes: true });

    for (const entry of entries) {
      if (!entry.isDirectory()) continue;
      if (entry.name.startsWith('.')) continue;

      const fullPath = path.join(dirPath, entry.name);

      if (isGitRepository(fullPath)) {
        const remoteUrl = getRemoteUrl(fullPath);
        results.push({
          name: entry.name,
          path: fullPath,
          remoteUrl,
        });
      }
    }
  } catch (err) {
    console.error(`扫描目录失败: ${dirPath}`, err);
  }

  return results;
}

export function getRemoteUrl(repoPath: string): string | undefined {
  try {
    const gitDir = path.join(repoPath, '.git');
    if (!fs.existsSync(gitDir)) return undefined;

    const configPath = path.join(repoPath, '.git', 'config');
    if (fs.existsSync(configPath)) {
      const config = fs.readFileSync(configPath, 'utf-8');
      const match = config.match(/url\s*=\s*(.+)/);
      if (match) return match[1].trim();
    }
  } catch {
    // ignore
  }
  return undefined;
}

/**
 * 获取当前分支名
 */
export async function getCurrentBranch(repoPath: string): Promise<string> {
  try {
    const gitClient = git(repoPath);
    const result = await gitClient.raw(['rev-parse', '--abbrev-ref', 'HEAD']);
    return result.trim();
  } catch {
    return 'unknown';
  }
}

/**
 * 获取所有分支列表
 */
export async function getAllBranches(repoPath: string): Promise<string[]> {
  try {
    const gitClient = git(repoPath);
    const result = await gitClient.raw(['branch', '--format=%(refname:short)']);
    return result.split('\n').map(b => b.trim()).filter(b => b.length > 0);
  } catch {
    return [];
  }
}

/**
 * 获取分支信息（当前分支 + 所有分支列表）
 */
export async function getBranchInfo(repoPath: string): Promise<{
  current: string;
  branches: string[];
}> {
  try {
    const gitClient = git(repoPath);
    const [current, branches] = await Promise.all([
      gitClient.raw(['rev-parse', '--abbrev-ref', 'HEAD']).catch(() => 'unknown'),
      gitClient.raw(['branch', '--format=%(refname:short)']).catch(() => ''),
    ]);
    return {
      current: current.trim(),
      branches: branches.split('\n').map(b => b.trim()).filter(b => b.length > 0),
    };
  } catch {
    return { current: 'unknown', branches: [] };
  }
}

/**
 * 从 %D 格式的 ref names 中提取第一个本地分支名
 * %D 格式示例: "HEAD -> main, origin/main" 或 "main" 或 "tag: v1.0, main"
 */
function extractBranchName(refNames: string): string | undefined {
  if (!refNames) return undefined;
  const parts = refNames.split(',').map(s => s.trim());
  for (const part of parts) {
    // 跳过 HEAD 指向
    let name = part;
    if (name.startsWith('HEAD -> ')) {
      name = name.slice('HEAD -> '.length);
    }
    // 跳过 tag 引用
    if (name.startsWith('tag:')) continue;
    // 跳过远程引用（如 origin/main, upstream/main）
    if (name.includes('/') && !name.startsWith('origin/')) {
      // 可能是本地分支如 feature/xxx，但也可能是其他 remote
      // 简单判断：如果第一个 / 之前的部分是已知 remote 名，则跳过
      // 这里我们保守处理：只跳过明确以 origin/ 开头的
    }
    if (name.startsWith('origin/')) continue;
    return name.trim();
  }
  return undefined;
}

/**
 * 获取提交历史（含文件变更详情和分支信息）
 * 通过一次 git log --numstat 调用获取全部数据，避免 N+1 问题
 * 使用 --branches 拉取所有分支的提交，%D 获取分支引用
 */
export async function fetchCommits(repoPath: string, options?: {
  since?: string;
  until?: string;
  author?: string;
  maxCount?: number;
}): Promise<CommitInfo[]> {
  const gitClient = git(repoPath);
  // %D: ref names without " (" prefix, e.g. "HEAD -> main, origin/main"
  const args: string[] = ['log', '--branches', '--pretty=format:%H|%an|%ae|%s|%ai|%P|%D', '--numstat'];

  if (options?.since) {
    args.push(`--since=${options.since}`);
  }
  if (options?.until) {
    args.push(`--until=${options.until}`);
  }
  if (options?.author) {
    args.push(`--author=${options.author}`);
  }
  if (options?.maxCount) {
    args.push(`-n${options.maxCount}`);
  }

  const result = await gitClient.raw(args);
  if (!result) return [];

  const commits: CommitInfo[] = [];
  const lines = result.split('\n');

  let currentCommit: Partial<CommitInfo> | null = null;
  let currentFiles: CommitFileInfo[] = [];

  const flushCommit = () => {
    if (currentCommit?.hash) {
      commits.push({
        hash: currentCommit.hash!,
        shortHash: currentCommit.shortHash!,
        authorName: currentCommit.authorName!,
        authorEmail: currentCommit.authorEmail!,
        message: currentCommit.message!,
        date: currentCommit.date!,
        isMerge: currentCommit.isMerge || false,
        filesChanged: currentFiles.length,
        insertions: currentFiles.reduce((sum, f) => sum + f.additions, 0),
        deletions: currentFiles.reduce((sum, f) => sum + f.deletions, 0),
        branch: currentCommit.branch,
        files: currentFiles.length > 0 ? [...currentFiles] : undefined,
      });
    }
  };

  for (const line of lines) {
    if (!line.trim()) continue;

    // Check if this is a commit line (contains | but not tab)
    if (line.includes('|') && !line.includes('\t')) {
      flushCommit();

      // Format: hash|authorName|authorEmail|message|date|parents|refNames
      const parts = line.split('|');
      const hash = parts[0];
      const authorName = parts[1];
      const authorEmail = parts[2];
      // message may contain | chars, so join the remaining parts before the last 3
      const date = parts[parts.length - 3];
      const parents = parts[parts.length - 2];
      const refNames = parts[parts.length - 1];
      const message = parts.slice(3, parts.length - 3).join('|');

      currentFiles = [];

      currentCommit = {
        hash,
        shortHash: hash.substring(0, 7),
        authorName,
        authorEmail,
        message,
        date,
        isMerge: parents ? parents.split(' ').filter(Boolean).length > 1 : false,
        branch: extractBranchName(refNames),
      };
    } else if (line.includes('\t')) {
      // File stats line from --numstat: additions\deletions\tfilepath
      const parts = line.split('\t');
      if (parts.length >= 3) {
        const addStr = parts[0].trim();
        const delStr = parts[1].trim();
        const filePath = parts[2].trim();

        // Binary files show '-' in numstat, skip those
        if (addStr === '-' || delStr === '-') continue;

        const additions = parseInt(addStr, 10) || 0;
        const deletions = parseInt(delStr, 10) || 0;
        currentFiles.push({
          filePath,
          status: additions > 0 && deletions > 0 ? 'modified' : additions > 0 ? 'added' : 'deleted',
          additions,
          deletions,
        });
      }
    }
  }

  // Flush the last commit
  flushCommit();

  return commits;
}

/**
 * 获取单个 commit 的文件变更（仅在需要详细信息时调用）
 */
export async function getCommitFiles(repoPath: string, hash: string): Promise<CommitFileInfo[]> {
  const gitClient = git(repoPath);
  const result = await gitClient.raw(['show', '--pretty=format:', '--numstat', hash]);
  if (!result) return [];

  return result.split('\n')
    .filter(line => line.includes('\t'))
    .map(line => {
      const parts = line.split('\t');
      if (parts.length < 3) return null;
      const addStr = parts[0].trim();
      const delStr = parts[1].trim();
      if (addStr === '-' || delStr === '-') return null;
      const additions = parseInt(addStr, 10) || 0;
      const deletions = parseInt(delStr, 10) || 0;
      const filePath = parts[2].trim();
      return {
        filePath,
        status: additions > 0 && deletions > 0 ? 'modified' : additions > 0 ? 'added' : 'deleted',
        additions,
        deletions,
      };
    })
    .filter((f): f is NonNullable<typeof f> => f !== null);
}

/**
 * 获取所有 commit → 分支映射
 * 对每个本地分支执行 `git rev-list <branch>` 拿到该分支能到达的所有 commit hash
 * 一个 commit 可能属于多个分支，这里选第一个非默认分支（优先业务分支）
 */
export async function buildCommitBranchMap(repoPath: string): Promise<Map<string, string>> {
  const map = new Map<string, string>();
  try {
    const gitClient = git(repoPath);
    const branchesRaw = await gitClient.raw(['branch', '--format=%(refname:short)']).catch(() => '');
    const branches = branchesRaw.split('\n').map(b => b.trim()).filter(b => b.length > 0);

    // 优先级：非 main/master 的业务分支在前，让业务分支上的 commit 优先归属业务分支
    branches.sort((a, b) => {
      const aIsMain = a === 'main' || a === 'master';
      const bIsMain = b === 'main' || b === 'master';
      if (aIsMain === bIsMain) return 0;
      return aIsMain ? 1 : -1;
    });

    for (const branch of branches) {
      try {
        const revList = await gitClient.raw(['rev-list', branch]);
        const hashes = revList.split('\n').map(h => h.trim()).filter(h => h.length > 0);
        for (const h of hashes) {
          if (!map.has(h)) {
            map.set(h, branch);
          }
        }
      } catch {
        // 单个分支失败不影响其他
      }
    }
  } catch (err) {
    console.error('构建 commit-branch 映射失败:', err);
  }
  return map;
}

/**
 * 为历史上没有分支信息的提交补齐分支。
 * 分支信息是在 v1.2.0 才开始保存的，因此仅同步增量提交不足以修复旧数据。
 */
function backfillCommitBranches(
  db: ReturnType<typeof getDatabase>,
  projectId: number,
  branchMap: Map<string, string>,
): void {
  // 清理早期解析逻辑写入的前导/尾随空格，避免同一分支被拆成两个名称。
  db.prepare(
    `UPDATE commits SET branch = trim(branch)
     WHERE project_id = ? AND branch IS NOT NULL AND trim(branch) != branch`
  ).run(projectId);

  if (branchMap.size === 0) return;

  const missingCommits = db.prepare(
    `SELECT hash FROM commits
     WHERE project_id = ? AND (branch IS NULL OR trim(branch) = '')`
  ).all(projectId) as { hash: string }[];

  if (missingCommits.length === 0) return;

  const updateBranch = db.prepare(
    `UPDATE commits SET branch = ?
     WHERE project_id = ? AND hash = ? AND (branch IS NULL OR trim(branch) = '')`
  );

  const update = db.transaction(() => {
    for (const commit of missingCommits) {
      const branch = branchMap.get(commit.hash);
      if (branch) {
        updateBranch.run(branch, projectId, commit.hash);
      }
    }
  });

  update();
}

/**
 * 刷新项目提交记录（首次导入或全量刷新）
 * 使用事务批量写入，仅查询近2个月的提交
 */
export async function refreshProject(projectId: number): Promise<number> {
  const project = getProjectById(projectId);
  if (!project) throw new Error(`项目不存在: ${projectId}`);

  const db = getDatabase();

  // 获取该项目的最后同步时间（用于增量判断）
  const lastCommit = db.prepare(
    'SELECT date FROM commits WHERE project_id = ? ORDER BY date DESC LIMIT 1'
  ).get(projectId) as { date: string } | undefined;

  // 如果有历史数据，做增量；否则首次全量（近2月）
  const sinceDate = lastCommit
    ? lastCommit.date
    : new Date(Date.now() - 60 * 24 * 60 * 60 * 1000).toISOString().split('T')[0]; // 2 months ago

  // 通过 rev-list 获取完整映射：%D 只会在分支尖端显示分支名。
  const branchMap = await buildCommitBranchMap(project.path);

  // 旧版本已经导入的提交可能没有 branch，需要在增量同步前统一回填。
  backfillCommitBranches(db, projectId, branchMap);

  const commits = await fetchCommits(project.path, { since: sinceDate });

  // 先取出这些 hash 中已存在的集合，用于精确判断"新增" vs "已存在"
  const hashes = commits.map(c => c.hash);
  const existing = new Set<string>();
  if (hashes.length > 0) {
    // 分批查询，避免 SQL 参数过多
    const CHUNK = 500;
    for (let i = 0; i < hashes.length; i += CHUNK) {
      const slice = hashes.slice(i, i + CHUNK);
      const placeholders = slice.map(() => '?').join(',');
      const rows = db.prepare(
        `SELECT hash FROM commits WHERE project_id = ? AND hash IN (${placeholders})`
      ).all(projectId, ...slice) as { hash: string }[];
      for (const r of rows) existing.add(r.hash);
    }
  }

  let insertedCount = 0;

  // 使用事务批量写入
  const upsertStmt = db.prepare(`
    INSERT OR REPLACE INTO commits
    (project_id, hash, short_hash, author_name, author_email, message, date, is_merge, files_changed, insertions, deletions, branch)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const fileStmt = db.prepare(
    'INSERT OR REPLACE INTO commit_files (commit_id, file_path, status, additions, deletions) VALUES (?, ?, ?, ?, ?)'
  );

  const transaction = db.transaction(() => {
    for (const commit of commits) {
      const branch = commit.branch ?? branchMap.get(commit.hash) ?? null;

      const result = upsertStmt.run(
        projectId,
        commit.hash,
        commit.shortHash,
        commit.authorName,
        commit.authorEmail,
        commit.message,
        commit.date,
        commit.isMerge ? 1 : 0,
        commit.filesChanged,
        commit.insertions,
        commit.deletions,
        branch
      );

      const commitId = result.lastInsertRowid as number;

      // 写入文件变更详情（来自 --numstat，无需额外 git show）
      if (commit.files && commit.files.length > 0) {
        for (const file of commit.files) {
          fileStmt.run(commitId, file.filePath, file.status, file.additions, file.deletions);
        }
      }

      // 只统计真正新增的 commit（本次前不存在的）
      if (!existing.has(commit.hash)) {
        insertedCount++;
      }
    }
  });

  if (commits.length > 0) {
    transaction();
  }

  // 即使本次没有新增提交，也要更新同步时间并记录当前分支。
  const currentBranch = await getCurrentBranch(project.path).catch(() => null);
  db.prepare('UPDATE projects SET last_sync_time = CURRENT_TIMESTAMP, current_branch = ? WHERE id = ?').run(currentBranch, projectId);

  return insertedCount;
}

/**
 * 同步所有已管理项目（启动时调用，或手动触发）
 * 对每个项目执行增量刷新
 */
export async function syncAllProjects(): Promise<{ projectId: number; count: number }[]> {
  const projects = listProjects();
  const results: { projectId: number; count: number }[] = [];

  for (const project of projects) {
    try {
      const count = await refreshProject(project.id);
      results.push({ projectId: project.id, count });
    } catch (err) {
      console.error(`同步项目 ${project.name} 失败:`, err);
      results.push({ projectId: project.id, count: 0 });
    }
  }

  return results;
}

export async function addProjectFromPath(projectPath: string): Promise<number> {
  if (!isGitRepository(projectPath)) {
    throw new Error(`不是有效的 Git 仓库: ${projectPath}`);
  }

  const projectName = path.basename(projectPath);
  const remoteUrl = getRemoteUrl(projectPath);
  const id = addProject(projectName, projectPath, remoteUrl);

  // 首次导入：仅拉取近2月提交
  await refreshProject(id);

  return id;
}

export async function autoDetectIdentities(): Promise<{ name: string; email: string }[]> {
  const identities: { name: string; email: string }[] = [];
  const seen = new Set<string>();

  // Try to get from git config
  try {
    const gitConfigPath = path.join(process.env.HOME || process.env.USERPROFILE || '', '.gitconfig');
    if (fs.existsSync(gitConfigPath)) {
      const config = fs.readFileSync(gitConfigPath, 'utf-8');
      const nameMatch = config.match(/name\s*=\s*(.+)/);
      const emailMatch = config.match(/email\s*=\s*(.+)/);
      if (nameMatch && emailMatch) {
        const key = `${nameMatch[1].trim()}|${emailMatch[1].trim()}`;
        if (!seen.has(key)) {
          seen.add(key);
          identities.push({ name: nameMatch[1].trim(), email: emailMatch[1].trim() });
        }
      }
    }
  } catch {
    // ignore
  }

  return identities;
}
