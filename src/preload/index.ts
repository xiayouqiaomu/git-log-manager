import { contextBridge, ipcRenderer } from 'electron';

contextBridge.exposeInMainWorld('electronAPI', {
  // Window controls
  windowMinimize: () => ipcRenderer.invoke('window:minimize'),
  windowMaximize: () => ipcRenderer.invoke('window:maximize'),
  windowClose: () => ipcRenderer.invoke('window:close'),
  windowIsMaximized: () => ipcRenderer.invoke('window:is-maximized'),
  onWindowMaximize: (callback: (isMaximized: boolean) => void) => {
    ipcRenderer.on('window:maximize-change', (_event, isMaximized: boolean) => callback(isMaximized));
  },

  // Store
  storeGet: (key: string) => ipcRenderer.invoke('store:get', key),
  storeSet: (key: string, value: unknown) => ipcRenderer.invoke('store:set', key, value),
  storeDelete: (key: string) => ipcRenderer.invoke('store:delete', key),

  // Git operations
  gitScanDirectory: (dirPath: string) => ipcRenderer.invoke('git:scan-directory', dirPath),
  gitAddProject: (projectPath: string) => ipcRenderer.invoke('git:add-project', projectPath),
  gitGetCommits: (projectPath: string, options?: unknown) => ipcRenderer.invoke('git:get-commits', projectPath, options),
  gitGetCommitFiles: (projectPath: string, hash: string) => ipcRenderer.invoke('git:get-commit-files', hash),

  // Project operations
  projectAdd: (project: unknown) => ipcRenderer.invoke('project:add', project),
  projectRemove: (projectId: number) => ipcRenderer.invoke('project:remove', projectId),
  projectList: () => ipcRenderer.invoke('project:list'),
  projectRefresh: (projectId: number) => ipcRenderer.invoke('project:refresh', projectId),
  syncAllProjects: () => ipcRenderer.invoke('git:sync-all-projects'),

  // Database operations
  dbQuery: (sql: string, params?: unknown[]) => ipcRenderer.invoke('db:query', sql, params),
  dbExecute: (sql: string, params?: unknown[]) => ipcRenderer.invoke('db:execute', sql, params),

  // Shell
  openExternal: (url: string) => ipcRenderer.invoke('shell:open-external', url),

  // Dialog
  dialogOpenDirectory: () => ipcRenderer.invoke('dialog:open-directory'),

  // Identity operations
  identityAutoDetect: () => ipcRenderer.invoke('git:auto-detect-identities'),

  // 健康扫描
  healthScanAll: (projects: { id: number; path: string; name: string }[]) =>
    ipcRenderer.invoke('health:scan-all', projects),
  healthScanDependencies: (projectPaths: string[]) =>
    ipcRenderer.invoke('health:scan-dependencies', projectPaths),
  healthScanBranches: (projectPath: string) =>
    ipcRenderer.invoke('health:scan-branches', projectPath),
});

declare global {
  interface Window {
    electronAPI: {
      windowMinimize: () => Promise<void>;
      windowMaximize: () => Promise<void>;
      windowClose: () => Promise<void>;
      windowIsMaximized: () => Promise<boolean>;
      onWindowMaximize: (callback: (isMaximized: boolean) => void) => void;
      storeGet: (key: string) => Promise<unknown>;
      storeSet: (key: string, value: unknown) => Promise<void>;
      storeDelete: (key: string) => Promise<void>;
      gitScanDirectory: (dirPath: string) => Promise<unknown>;
      gitAddProject: (projectPath: string) => Promise<number>;
      gitGetCommits: (projectPath: string, options?: unknown) => Promise<unknown>;
      gitGetCommitFiles: (projectPath: string, hash: string) => Promise<unknown>;
      projectAdd: (project: unknown) => Promise<unknown>;
      projectRemove: (projectId: number) => Promise<void>;
      projectList: () => Promise<unknown>;
      projectRefresh: (projectId: number) => Promise<unknown>;
      syncAllProjects: () => Promise<{ projectId: number; count: number }[]>;
      dbQuery: (sql: string, params?: unknown[]) => Promise<unknown>;
      dbExecute: (sql: string, params?: unknown[]) => Promise<void>;
      openExternal: (url: string) => Promise<void>;
      dialogOpenDirectory: () => Promise<string>;
      identityAutoDetect: () => Promise<{ name: string; email: string }[]>;
      healthScanAll: (projects: { id: number; path: string; name: string }[]) => Promise<{
        projectId: number;
        projectPath: string;
        projectName: string;
        score: number;
        dependencies: { projectPath: string; projectName: string; deps: Record<string, string>; issues: { name: string; currentVersion: string; expectedVersion: string; status: string; suggestion: string }[]; score: number };
        codeScale: { weeks: { week: string; insertions: number; deletions: number; commits: number }[]; totalFiles: number; netLines: number; recentActivity: number; score: number };
        branches: { branches: { name: string; lastCommitDate: string; status: string; suggestion: string }[]; totalCount: number; zombieCount: number; mergedNotDeletedCount: number; hasMainBranch: boolean; score: number };
        lastScanTime: string;
      }[]>;
      healthScanDependencies: (projectPaths: string[]) => Promise<{
        projectPath: string;
        projectName: string;
        deps: Record<string, string>;
        issues: { name: string; currentVersion: string; expectedVersion: string; status: string; suggestion: string }[];
        score: number;
      }[]>;
      healthScanBranches: (projectPath: string) => Promise<{
        branches: { name: string; lastCommitDate: string; status: string; suggestion: string }[];
        totalCount: number;
        zombieCount: number;
        mergedNotDeletedCount: number;
        hasMainBranch: boolean;
        score: number;
      }>;
    };
  }
}

export type ElectronAPI = Window['electronAPI'];
