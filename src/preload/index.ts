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
  gitGetCurrentBranch: (repoPath: string) => ipcRenderer.invoke('git:get-current-branch', repoPath),
  gitGetAllBranches: (repoPath: string) => ipcRenderer.invoke('git:get-all-branches', repoPath),
  gitGetBranchInfo: (repoPath: string) => ipcRenderer.invoke('git:get-branch-info', repoPath),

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

  // Snippet operations
  snippetList: () => ipcRenderer.invoke('snippet:list'),
  snippetGenerateId: () => ipcRenderer.invoke('snippet:generate-id'),
  snippetAdd: (id: string, title: string, content: string, category: string) => ipcRenderer.invoke('snippet:add', id, title, content, category),
  snippetUpdate: (id: string, title: string, content: string, category: string) => ipcRenderer.invoke('snippet:update', id, title, content, category),
  snippetDelete: (id: string) => ipcRenderer.invoke('snippet:delete', id),
  snippetBatchDelete: (ids: string[]) => ipcRenderer.invoke('snippet:batch-delete', ids),
  snippetTogglePin: (id: string) => ipcRenderer.invoke('snippet:toggle-pin', id),
  snippetIncrementCopy: (id: string) => ipcRenderer.invoke('snippet:increment-copy', id),
  snippetExport: () => ipcRenderer.invoke('snippet:export'),
  snippetImport: () => ipcRenderer.invoke('snippet:import'),

  // Report (AI 周报，流式)
  reportGenerate: (reports: unknown, dateLabel: string) => ipcRenderer.invoke('report:generate', reports, dateLabel),
  reportCancel: (sessionId: string) => ipcRenderer.invoke('report:cancel', sessionId),
  onReportStreamChunk: (cb: (payload: { sessionId: string; text: string }) => void) => {
    const handler = (_e: unknown, payload: { sessionId: string; text: string }) => cb(payload);
    ipcRenderer.on('report:stream-chunk', handler);
    return () => ipcRenderer.removeListener('report:stream-chunk', handler);
  },
  onReportStreamEnd: (cb: (payload: { sessionId: string; fullMarkdown: string }) => void) => {
    const handler = (_e: unknown, payload: { sessionId: string; fullMarkdown: string }) => cb(payload);
    ipcRenderer.on('report:stream-end', handler);
    return () => ipcRenderer.removeListener('report:stream-end', handler);
  },
  onReportStreamError: (cb: (payload: { sessionId: string; message: string; recoverable: boolean }) => void) => {
    const handler = (_e: unknown, payload: { sessionId: string; message: string; recoverable: boolean }) => cb(payload);
    ipcRenderer.on('report:stream-error', handler);
    return () => ipcRenderer.removeListener('report:stream-error', handler);
  },

  // AI Config
  aiConfigGet: () => ipcRenderer.invoke('ai-config:get'),
  aiConfigSet: (cfg: unknown) => ipcRenderer.invoke('ai-config:set', cfg),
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
      gitGetCurrentBranch: (repoPath: string) => Promise<string>;
      gitGetAllBranches: (repoPath: string) => Promise<string[]>;
      gitGetBranchInfo: (repoPath: string) => Promise<{ current: string; branches: string[] }>;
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
      snippetList: () => Promise<{
        id: string;
        title: string;
        content: string;
        category: string;
        pinned: number;
        copy_count: number;
        created_at: string;
        updated_at: string;
        last_used_at: string;
      }[]>;
      snippetGenerateId: () => Promise<string>;
      snippetAdd: (id: string, title: string, content: string, category: string) => Promise<void>;
      snippetUpdate: (id: string, title: string, content: string, category: string) => Promise<void>;
      snippetDelete: (id: string) => Promise<void>;
      snippetBatchDelete: (ids: string[]) => Promise<void>;
      snippetTogglePin: (id: string) => Promise<void>;
      snippetIncrementCopy: (id: string) => Promise<void>;
      snippetExport: () => Promise<{ canceled?: boolean; success?: boolean; count?: number }>;
      snippetImport: () => Promise<{ canceled?: boolean; success?: boolean; count?: number }>;
      reportGenerate: (reports: unknown, dateLabel: string) => Promise<{ ok: boolean; sessionId?: string; degraded?: boolean; reason?: string; message?: string }>;
      reportCancel: (sessionId: string) => Promise<void>;
      onReportStreamChunk: (cb: (payload: { sessionId: string; text: string }) => void) => () => void;
      onReportStreamEnd: (cb: (payload: { sessionId: string; fullMarkdown: string }) => void) => () => void;
      onReportStreamError: (cb: (payload: { sessionId: string; message: string; recoverable: boolean }) => void) => () => void;
      aiConfigGet: () => Promise<{ enabled: boolean; apiKey: string; baseURL: string; model: string }>;
      aiConfigSet: (cfg: unknown) => Promise<void>;
    };
  }
}

export type ElectronAPI = Window['electronAPI'];
