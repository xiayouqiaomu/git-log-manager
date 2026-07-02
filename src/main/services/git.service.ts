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
 * 获取提交历史（含文件变更详情）
 * 通过一次 git log --numstat 调用获取全部数据，避免 N+1 问题
 */
export async function fetchCommits(repoPath: string, options?: {
  since?: string;
  until?: string;
  author?: string;
  maxCount?: number;
}): Promise<CommitInfo[]> {
  const gitClient = git(repoPath);
  const args: string[] = ['log', '--pretty=format:%H|%an|%ae|%s|%ai|%P', '--numstat'];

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
        files: currentFiles.length > 0 ? [...currentFiles] : undefined,
      });
    }
  };

  for (const line of lines) {
    if (!line.trim()) continue;

    // Check if this is a commit line (contains | but not tab)
    if (line.includes('|') && !line.includes('\t')) {
      flushCommit();

      const [hash, authorName, authorEmail, message, date, parents] = line.split('|');
      currentFiles = [];

      currentCommit = {
        hash,
        shortHash: hash.substring(0, 7),
        authorName,
        authorEmail,
        message,
        date,
        isMerge: parents ? parents.split(' ').length > 1 : false,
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

  const commits = await fetchCommits(project.path, { since: sinceDate });
  if (commits.length === 0) return 0;

  let insertedCount = 0;

  // 使用事务批量写入
  const upsertStmt = db.prepare(`
    INSERT OR REPLACE INTO commits
    (project_id, hash, short_hash, author_name, author_email, message, date, is_merge, files_changed, insertions, deletions)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const fileStmt = db.prepare(
    'INSERT OR REPLACE INTO commit_files (commit_id, file_path, status, additions, deletions) VALUES (?, ?, ?, ?, ?)'
  );

  const transaction = db.transaction(() => {
    for (const commit of commits) {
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
        commit.deletions
      );

      const commitId = result.lastInsertRowid as number;

      // 写入文件变更详情（来自 --numstat，无需额外 git show）
      if (commit.files && commit.files.length > 0) {
        for (const file of commit.files) {
          fileStmt.run(commitId, file.filePath, file.status, file.additions, file.deletions);
        }
      }

      insertedCount++;
    }
  });

  transaction();

  // 更新项目同步时间
  db.prepare('UPDATE projects SET last_sync_time = CURRENT_TIMESTAMP WHERE id = ?').run(projectId);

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
