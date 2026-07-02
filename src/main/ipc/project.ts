import { ipcMain } from 'electron';
import {
  addProject,
  removeProject,
  listProjects,
  getProjectById,
  getProjectByPath,
} from '../services/db.service';

ipcMain.handle('project:add', async (_event, project: { name: string; path: string; remoteUrl?: string }) => {
  return addProject(project.name, project.path, project.remoteUrl);
});

ipcMain.handle('project:remove', async (_event, projectId: number) => {
  return removeProject(projectId);
});

ipcMain.handle('project:list', async () => {
  return listProjects();
});

ipcMain.handle('project:get', async (_event, projectId: number) => {
  return getProjectById(projectId);
});

ipcMain.handle('project:get-by-path', async (_event, projectPath: string) => {
  return getProjectByPath(projectPath);
});

ipcMain.handle('project:refresh', async (_event, projectId: number) => {
  const { refreshProject } = require('../services/git.service');
  return refreshProject(projectId);
});

console.log('[IPC] Project handlers registered');
