import { marked } from 'marked';
import DOMPurify from 'dompurify';

// marked 默认同步返回 string；dompurify 防 XSS（commit message 来自外部仓库）
export function renderMarkdown(md: string): string {
  const raw = DOMPurify.sanitize(marked.parse(md, { async: false }) as string);
  // 包裹容器让长内容自动换行，防止 markdown 左侧被裁剪
  return `<div style="word-break:break-word;overflow-wrap:break-word;overflow-x:auto">${raw}</div>`;
}
