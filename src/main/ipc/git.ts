import { ipcMain } from 'electron';
import {
  scanDirectory,
  isGitRepository,
  fetchCommits,
  getCommitFiles,
  addProjectFromPath,
  refreshProject,
  syncAllProjects,
  autoDetectIdentities,
} from '../services/git.service';
import { listProjects, getProjectById } from '../services/db.service';

ipcMain.handle('git:scan-directory', async (_event, dirPath: string) => {
  return scanDirectory(dirPath);
});

ipcMain.handle('git:check-repo', async (_event, dirPath: string) => {
  return isGitRepository(dirPath);
});

ipcMain.handle('git:get-commits', async (_event, projectPath: string, options?: any) => {
  const commits = await fetchCommits(projectPath, options);
  return commits;
});

ipcMain.handle('git:get-commit-files', async (_event, projectPath: string, hash: string) => {
  return getCommitFiles(projectPath, hash);
});

ipcMain.handle('git:add-project', async (_event, projectPath: string) => {
  return addProjectFromPath(projectPath);
});

ipcMain.handle('git:refresh-project', async (_event, projectId: number) => {
  return refreshProject(projectId);
});

ipcMain.handle('git:sync-all-projects', async () => {
  return syncAllProjects();
});

ipcMain.handle('git:list-projects', async () => {
  return listProjects();
});

ipcMain.handle('git:auto-detect-identities', async () => {
  return autoDetectIdentities();
});

console.log('[IPC] Git handlers registered');
