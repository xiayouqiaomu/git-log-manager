import { ipcMain } from 'electron';
import * as healthService from '../services/health.service';

ipcMain.handle('health:scan-all', async (_event, projects: { id: number; path: string; name: string }[]) => {
  console.log('[Health IPC] health:scan-all called with', projects.length, 'projects');
  const results = await healthService.scanAll(projects);
  return results;
});

ipcMain.handle('health:scan-dependencies', async (_event, projectPaths: string[]) => {
  console.log('[Health IPC] health:scan-dependencies called');
  return healthService.scanDependencies(projectPaths);
});

ipcMain.handle('health:scan-branches', async (_event, projectPath: string) => {
  console.log('[Health IPC] health:scan-branches called for', projectPath);
  return healthService.scanBranches(projectPath);
});

console.log('[Health IPC] Handlers registered');
