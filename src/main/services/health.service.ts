import * as fs from 'fs';
import * as path from 'path';
import { simpleGit } from 'simple-git';
import { query } from './db.service';
import { isGitRepository } from './git.service';

// ============================================================================
// 类型定义
// ============================================================================

export interface DepIssue {
  name: string;
  currentVersion: string;
  expectedVersion: string;
  status: 'latest' | 'minor-behind' | 'major-behind' | 'inconsistent';
  suggestion: string;
}

export interface DepScanResult {
  projectPath: string;
  projectName: string;
  deps: Record<string, string>;
  issues: DepIssue[];
  score: number;
}

export interface CodeScaleData {
  weeks: { week: string; insertions: number; deletions: number; commits: number }[];
  totalFiles: number;
  netLines: number;
  recentActivity: number;
  score: number;
}

export interface BranchInfo {
  name: string;
  lastCommitDate: string;
  status: 'active' | 'merged-not-deleted' | 'zombie';
  suggestion: string;
}

export interface BranchScanResult {
  branches: BranchInfo[];
  totalCount: number;
  zombieCount: number;
  mergedNotDeletedCount: number;
  hasMainBranch: boolean;
  score: number;
}

export interface HealthReport {
  projectId: number;
  projectPath: string;
  projectName: string;
  score: number;
  dependencies: DepScanResult;
  codeScale: CodeScaleData;
  branches: BranchScanResult;
  lastScanTime: string;
}

// ============================================================================
// 工具函数
// ============================================================================

/**
 * 解析语义化版本号，返回 [major, minor, patch] 或 null
 */
function parseSemver(version: string): [number, number, number] | null {
  // 去掉 ^ ~ > = < >= <= 前缀
  const cleaned = version.replace(/^[\^~>=<]+\s*/, '').trim();
  const parts = cleaned.split('.');
  if (parts.length < 3) return null;
  const major = parseInt(parts[0], 10);
  const minor = parseInt(parts[1], 10);
  const patch = parseInt(parts[2], 10);
  if (isNaN(major) || isNaN(minor) || isNaN(patch)) return null;
  return [major, minor, patch];
}

/**
 * 判断两个版本之间是否差异较大
 */
function compareVersions(current: string, other: string): 'major-behind' | 'minor-behind' | 'latest' {
  const cv = parseSemver(current);
  const ov = parseSemver(other);
  if (!cv || !ov) return 'latest';
  if (cv[0] < ov[0]) return 'major-behind';
  if (cv[0] === ov[0] && cv[1] < ov[1]) return 'minor-behind';
  return 'latest';
}

// ============================================================================
// 依赖扫描
// ============================================================================

/**
 * 扫描项目依赖健康状态
 * 离线模式：检查版本格式规范、跨项目一致性、固定版本问题
 */
export function scanDependencies(projectPaths: string[]): DepScanResult[] {
  const results: DepScanResult[] = [];

  for (const projectPath of projectPaths) {
    const projectName = path.basename(projectPath);
    const deps: Record<string, string> = {};
    const issues: DepIssue[] = [];

    const pkgPath = path.join(projectPath, 'package.json');

    try {
      if (!fs.existsSync(pkgPath)) {
        // 项目没有 package.json，返回空结果
        results.push({
          projectPath,
          projectName,
          deps: {},
          issues: [],
          score: 100,
        });
        continue;
      }

      const raw = fs.readFileSync(pkgPath, 'utf-8');
      const pkg = JSON.parse(raw);

      const allDeps: Record<string, string> = {
        ...(pkg.dependencies || {}),
        ...(pkg.devDependencies || {}),
      };

      for (const [name, version] of Object.entries(allDeps)) {
        const verStr = String(version);
        deps[name] = verStr;

        // 检查不固定版本
        if (verStr === '*' || verStr === 'latest' || verStr === '') {
          issues.push({
            name,
            currentVersion: verStr,
            expectedVersion: '^x.y.z',
            status: 'inconsistent',
            suggestion: `"${name}" 使用不固定版本 "${verStr}"，建议锁定具体版本或使用 ^ 范围`,
          });
          continue;
        }

        // 检查版本格式是否规范（有 ^/~ 前缀视为正常范围）
        const hasRangePrefix = verStr.startsWith('^') || verStr.startsWith('~');
        if (!hasRangePrefix && !verStr.match(/^\d+\.\d+\.\d+$/)) {
          issues.push({
            name,
            currentVersion: verStr,
            expectedVersion: '^x.y.z',
            status: 'inconsistent',
            suggestion: `"${name}" 版本格式不规范 "${verStr}"，建议使用 "^x.y.z" 范围格式`,
          });
        }
      }
    } catch (err) {
      console.error(`[Health] 读取 ${projectPath}/package.json 失败:`, err);
      results.push({
        projectPath,
        projectName,
        deps: {},
        issues: [{
          name: 'package.json',
          currentVersion: 'N/A',
          expectedVersion: 'N/A',
          status: 'inconsistent',
          suggestion: '无法读取或解析 package.json 文件',
        }],
        score: 20,
      });
      continue;
    }

    // 评分：issues 越少分越高，每个 issue -5 分，最低 20
    const score = Math.max(20, 100 - issues.length * 5);
    results.push({ projectPath, projectName, deps, issues, score });
  }

  // 跨项目版本一致性检查
  const versionMap = new Map<string, Map<string, string[]>>();
  for (const result of results) {
    for (const [name, version] of Object.entries(result.deps)) {
      if (!versionMap.has(name)) {
        versionMap.set(name, new Map());
      }
      const verMap = versionMap.get(name)!;
      if (!verMap.has(version)) {
        verMap.set(version, []);
      }
      verMap.get(version)!.push(result.projectPath);
    }
  }

  for (const [pkgName, verMap] of versionMap) {
    if (verMap.size > 1) {
      // 同一包在不同项目中版本不一致
      const versions = Array.from(verMap.entries());
      const maxVer = versions.map(([v]) => v).sort((a, b) => {
        const av = parseSemver(a);
        const bv = parseSemver(b);
        if (!av || !bv) return 0;
        if (av[0] !== bv[0]) return bv[0] - av[0];
        if (av[1] !== bv[1]) return bv[1] - av[1];
        return bv[2] - av[2];
      })[0];

      for (const [version, paths] of versions) {
        if (version !== maxVer) {
          const status = compareVersions(version, maxVer);
          for (const projPath of paths) {
            const result = results.find(r => r.projectPath === projPath);
            if (result) {
              result.issues.push({
                name: pkgName,
                currentVersion: version,
                expectedVersion: maxVer,
                status,
                suggestion: `跨项目版本不一致: "${pkgName}" 在 "${path.basename(projPath)}" 使用 ${version}，但其他项目使用 ${maxVer}`,
              });
              // 重新评分
              result.score = Math.max(20, 100 - result.issues.length * 5);
            }
          }
        }
      }
    }
  }

  return results;
}

// ============================================================================
// 分支扫描
// ============================================================================

/**
 * 扫描项目分支健康状态
 */
export async function scanBranches(projectPath: string): Promise<BranchScanResult> {
  const fallback: BranchScanResult = {
    branches: [],
    totalCount: 0,
    zombieCount: 0,
    mergedNotDeletedCount: 0,
    hasMainBranch: false,
    score: 100,
  };

  try {
    if (!isGitRepository(projectPath)) {
      return fallback;
    }

    const git = simpleGit(projectPath);

    // 获取所有分支及最后提交日期
    const branchResult = await git.raw([
      'for-each-ref',
      '--format=%(refname:short)|%(committerdate:iso8601)',
      'refs/heads/',
    ]);

    const branchLines = branchResult.trim().split('\n').filter(Boolean);
    const now = Date.now();
    const thirtyDaysMs = 30 * 24 * 60 * 60 * 1000;

    // 检查 main/master 分支
    let hasMainBranch = false;

    // 获取已合并到 main/master 的分支
    let mergedBranches = new Set<string>();
    try {
      const mainMerged = await git.raw(['branch', '--merged', 'main']);
      mainMerged.split('\n')
        .map(l => l.replace(/^\*?\s+/, '').trim())
        .filter(Boolean)
        .forEach(b => mergedBranches.add(b));
      hasMainBranch = branchLines.some(l => l.startsWith('main|'));
    } catch {
      // main 分支可能不存在
    }

    try {
      const masterMerged = await git.raw(['branch', '--merged', 'master']);
      masterMerged.split('\n')
        .map(l => l.replace(/^\*?\s+/, '').trim())
        .filter(Boolean)
        .forEach(b => mergedBranches.add(b));
      if (!hasMainBranch) {
        hasMainBranch = branchLines.some(l => l.startsWith('master|'));
      }
    } catch {
      // master 分支可能不存在
    }

    const branches: BranchInfo[] = [];
    let zombieCount = 0;
    let mergedNotDeletedCount = 0;

    for (const line of branchLines) {
      const parts = line.split('|');
      const name = parts[0].trim();
      const dateStr = parts.slice(1).join('|').trim();
      const commitDate = new Date(dateStr);
      const ageMs = now - commitDate.getTime();
      const isZombie = ageMs > thirtyDaysMs;
      const isMerged = mergedBranches.has(name);

      let status: BranchInfo['status'] = 'active';
      let suggestion = '';

      // 跳过 main 和 master 分支的分类
      if (name === 'main' || name === 'master') {
        status = 'active';
        suggestion = '';
      } else if (isMerged) {
        status = 'merged-not-deleted';
        suggestion = `分支 "${name}" 已合并但未删除，建议清理`;
        mergedNotDeletedCount++;
      } else if (isZombie) {
        status = 'zombie';
        suggestion = `分支 "${name}" 最后提交超过30天（${Math.floor(ageMs / (24 * 60 * 60 * 1000))}天），可能是僵尸分支`;
        zombieCount++;
      }

      branches.push({
        name,
        lastCommitDate: commitDate.toISOString(),
        status,
        suggestion,
      });
    }

    const totalCount = branches.length;

    // 评分
    let score = 100 - (zombieCount * 10) - (mergedNotDeletedCount * 3);
    // 总数过多扣分
    if (totalCount > 20) {
      score -= (totalCount - 20) * 2;
    }
    score = Math.max(10, score);

    return {
      branches,
      totalCount,
      zombieCount,
      mergedNotDeletedCount,
      hasMainBranch,
      score,
    };
  } catch (err) {
    console.error(`[Health] 扫描分支失败 (${projectPath}):`, err);
    return fallback;
  }
}

// ============================================================================
// 代码规模扫描
// ============================================================================

/**
 * 扫描项目代码规模数据
 */
export function scanCodeScale(projectId: number, projectName: string): CodeScaleData {
  const fallback: CodeScaleData = {
    weeks: [],
    totalFiles: 0,
    netLines: 0,
    recentActivity: 0,
    score: 50,
  };

  try {
    // 过去12周的周级增删统计
    // 先查天级数据（避免 SQLite strftime 在 Git 日期格式上的兼容问题），再在 TS 层按周聚合
    const dailyStats = query(
      `SELECT
        substr(date, 1, 10) as day,
        SUM(insertions) as total_insertions,
        SUM(deletions) as total_deletions,
        COUNT(*) as commit_count
      FROM commits
      WHERE project_id = ?
        AND date >= date('now', '-84 days', 'localtime')
      GROUP BY day
      ORDER BY day ASC`,
      [projectId]
    ) as { day: string; total_insertions: number; total_deletions: number; commit_count: number }[];

    // TS 层按周一聚合到周
    type WeekBucket = { week: string; insertions: number; deletions: number; commits: number };
    const weekMap = new Map<string, WeekBucket>();
    for (const row of dailyStats) {
      // 计算该日期所在周的周一日期 (YYYY-MM-DD)
      const d = new Date(row.day + 'T00:00:00');
      const dayOfWeek = d.getDay(); // 0=Sun, 1=Mon, ...
      const monday = new Date(d);
      monday.setDate(d.getDate() - ((dayOfWeek + 6) % 7));

      const key = `${monday.getMonth() + 1}/${monday.getDate()}`; // e.g. "6/29"
      const existing = weekMap.get(key);
      if (existing) {
        existing.insertions += row.total_insertions || 0;
        existing.deletions += row.total_deletions || 0;
        existing.commits += row.commit_count || 0;
      } else {
        weekMap.set(key, {
          week: key,
          insertions: row.total_insertions || 0,
          deletions: row.total_deletions || 0,
          commits: row.commit_count || 0,
        });
      }
    }
    const weeks = Array.from(weekMap.values()).sort(
      (a, b) => a.week.localeCompare(b.week)
    );

    // 总文件数
    const fileResult = query(
      `SELECT COUNT(DISTINCT cf.file_path) as total_files
       FROM commit_files cf
       JOIN commits c ON cf.commit_id = c.id
       WHERE c.project_id = ?`,
      [projectId]
    ) as { total_files: number }[];
    const totalFiles = fileResult?.[0]?.total_files || 0;

    // 净增行数
    const netResult = query(
      `SELECT SUM(insertions) - SUM(deletions) as net_lines
       FROM commits
       WHERE project_id = ?`,
      [projectId]
    ) as { net_lines: number | null }[];
    const netLines = netResult?.[0]?.net_lines || 0;

    // 近30天活跃天数
    const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000)
      .toISOString()
      .split('T')[0];
    const activeResult = query(
      `SELECT COUNT(DISTINCT substr(date, 1, 10)) as active_days
       FROM commits
       WHERE project_id = ? AND date >= ?`,
      [projectId, thirtyDaysAgo]
    ) as { active_days: number }[];
    const recentActivity = activeResult?.[0]?.active_days || 0;

    // 评分：有持续增长得高分，零增长适当扣分，没有数据则基础分低
    let score = 50;
    const hasData = weeks.length > 0 || totalFiles > 0;

    if (hasData) {
      score = 70; // 有数据就70起步

      // 周级增长趋势加分
      const growingWeeks = weeks.filter(w => w.insertions > w.deletions).length;
      if (weeks.length > 0) {
        const growthRatio = growingWeeks / weeks.length;
        score += Math.round(growthRatio * 20); // 最高+20
      }

      // 活跃度加分
      if (recentActivity >= 20) {
        score += 10;
      } else if (recentActivity >= 10) {
        score += 5;
      } else if (recentActivity > 0) {
        score += 2;
      } else {
        score -= 10; // 30天内无活动扣分
      }

      // 净增行数接近0且文件数很少 → 扣分
      if (Math.abs(netLines) < 100 && totalFiles < 10) {
        score -= 15;
      }

      score = Math.max(10, Math.min(100, score));
    }

    return {
      weeks,
      totalFiles,
      netLines,
      recentActivity,
      score,
    };
  } catch (err) {
    console.error(`[Health] 扫描代码规模失败 (projectId=${projectId}):`, err);
    return fallback;
  }
}

// ============================================================================
// 项目健康扫描（汇总）
// ============================================================================

/**
 * 扫描单个项目的健康状态，汇总三个维度
 */
export async function scanProject(
  projectId: number,
  projectPath: string,
  projectName: string,
): Promise<HealthReport> {
  // 并行执行分支扫描和依赖扫描（代码规模是同步的）
  const depResults = scanDependencies([projectPath]);
  const depResult = depResults[0];

  const [branchResult] = await Promise.all([
    scanBranches(projectPath),
  ]);

  const codeScaleResult = scanCodeScale(projectId, projectName);

  // 加权计算：依赖 50% + 规模 25% + 分支 25%
  const weightedScore = Math.round(
    depResult.score * 0.5 +
    codeScaleResult.score * 0.25 +
    branchResult.score * 0.25,
  );

  return {
    projectId,
    projectPath,
    projectName,
    score: weightedScore,
    dependencies: depResult,
    codeScale: codeScaleResult,
    branches: branchResult,
    lastScanTime: new Date().toISOString(),
  };
}

// ============================================================================
// 批量扫描
// ============================================================================

/**
 * 并行扫描所有项目
 */
export async function scanAll(
  projects: { id: number; path: string; name: string }[],
): Promise<HealthReport[]> {
  const results = await Promise.all(
    projects.map(p => scanProject(p.id, p.path, p.name)),
  );
  return results;
}
