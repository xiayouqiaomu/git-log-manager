import { ipcMain } from 'electron';
import { query, execute } from '../services/db.service';

ipcMain.handle('db:query', async (_event, sql: string, params: any[] = []) => {
  return query(sql, params);
});

ipcMain.handle('db:execute', async (_event, sql: string, params: any[] = []) => {
  return execute(sql, params);
});

console.log('[IPC] Database handlers registered');
