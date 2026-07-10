import { ipcMain, dialog } from 'electron';
import * as crypto from 'crypto';
import * as fs from 'fs';
import {
  getSnippets,
  addSnippet,
  updateSnippet,
  deleteSnippet,
  togglePinSnippet,
  incrementCopyCount,
  batchDeleteSnippets,
  SnippetRow,
} from '../services/db.service';

ipcMain.handle('snippet:list', async () => {
  return getSnippets();
});

ipcMain.handle('snippet:generate-id', async () => {
  return crypto.randomUUID();
});

ipcMain.handle('snippet:add', async (_event, id: string, title: string, content: string, category: string) => {
  if (!id || !content?.trim()) throw new Error('参数不完整');
  addSnippet(id, title, content.trim(), category ?? '文本');
});

ipcMain.handle('snippet:update', async (_event, id: string, title: string, content: string, category: string) => {
  if (!id || !content?.trim()) throw new Error('参数不完整');
  updateSnippet(id, title, content.trim(), category ?? '文本');
});

ipcMain.handle('snippet:delete', async (_event, id: string) => {
  if (!id) throw new Error('缺少片段 ID');
  deleteSnippet(id);
});

ipcMain.handle('snippet:toggle-pin', async (_event, id: string) => {
  if (!id) throw new Error('缺少片段 ID');
  togglePinSnippet(id);
});

ipcMain.handle('snippet:increment-copy', async (_event, id: string) => {
  if (!id) throw new Error('缺少片段 ID');
  incrementCopyCount(id);
});

ipcMain.handle('snippet:batch-delete', async (_event, ids: string[]) => {
  if (!Array.isArray(ids) || ids.length === 0) throw new Error('缺少要删除的片段 ID');
  if (ids.some(id => !id || typeof id !== 'string')) throw new Error('包含无效的片段 ID');
  try {
    batchDeleteSnippets(ids);
    return { success: true, count: ids.length };
  } catch (err) {
    console.error('批量删除失败:', err);
    throw new Error('批量删除失败');
  }
});

ipcMain.handle('snippet:export', async () => {
  const result = await dialog.showSaveDialog({
    title: '导出文字片段',
    defaultPath: 'snippets.json',
    filters: [{ name: 'JSON', extensions: ['json'] }],
  });
  if (result.canceled || !result.filePath) return { canceled: true };

  const snippets = getSnippets();
  const data = {
    version: 1,
    exportedAt: new Date().toISOString(),
    snippets,
  };
  fs.writeFileSync(result.filePath, JSON.stringify(data, null, 2), 'utf-8');
  return { success: true, count: snippets.length };
});

ipcMain.handle('snippet:import', async () => {
  const result = await dialog.showOpenDialog({
    title: '导入文字片段',
    filters: [{ name: 'JSON', extensions: ['json'] }],
    properties: ['openFile'],
  });
  if (result.canceled || result.filePaths.length === 0) return { canceled: true };

  const filePath = result.filePaths[0];
  const raw = fs.readFileSync(filePath, 'utf-8');
  const data = JSON.parse(raw);
  const snippets = Array.isArray(data.snippets) ? data.snippets : Array.isArray(data) ? data : [];

  let count = 0;
  for (const item of snippets) {
    if (!item.content?.trim()) continue;
    const id = item.id || crypto.randomUUID();
    addSnippet(id, item.title || '', item.content.trim(), item.category || '文本');
    count++;
  }
  return { success: true, count };
});

console.log('[IPC] Snippet handlers registered');
