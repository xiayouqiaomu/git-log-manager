import { ipcMain } from 'electron';
import Store from 'electron-store';
import * as crypto from 'crypto';
import {
  generateReportStream,
  cancelReport,
  NoApiKeyError,
  ProjectReport,
  AiConfig,
} from '../services/ai-report.service';

const store = new Store();
const AI_CONFIG_KEY = 'ai-config';

function getAiConfig(): AiConfig {
  const cfg = store.get(AI_CONFIG_KEY) as AiConfig | undefined;
  return cfg ?? { enabled: false, apiKey: '', baseURL: '', model: 'gpt-4o-mini' };
}

ipcMain.handle('report:generate', async (event, reports: ProjectReport[], dateLabel: string) => {
  const config = getAiConfig();
  if (!config.enabled || !config.apiKey) {
    return { ok: false, degraded: true, reason: 'NO_API_KEY' };
  }

  const sessionId = crypto.randomUUID();
  const webContents = event.sender;
  const send = (channel: string, payload: unknown) => {
    if (!webContents.isDestroyed()) {
      webContents.send(channel, payload);
    }
  };

  // fire-and-forget：立即返回 sessionId，流式内容通过 stream-* 推送
  generateReportStream({
    sessionId,
    reports,
    dateLabel,
    config,
    onChunk: (text) => send('report:stream-chunk', { sessionId, text }),
  })
    .then((full) => {
      send('report:stream-end', { sessionId, fullMarkdown: full });
    })
    .catch((err) => {
      const message = err instanceof Error ? err.message : String(err);
      const recoverable = !(err instanceof NoApiKeyError);
      send('report:stream-error', { sessionId, message, recoverable });
    });

  return { ok: true, sessionId };
});

ipcMain.handle('report:cancel', (_e, sessionId: string) => {
  cancelReport(sessionId);
});

ipcMain.handle('ai-config:get', () => getAiConfig());

ipcMain.handle('ai-config:set', (_e, cfg: AiConfig) => {
  store.set(AI_CONFIG_KEY, cfg);
});

console.log('[IPC] Report handlers registered');
