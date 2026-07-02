# Git Log Manager V2 迭代设计文档

## 新增功能：开发者工具箱 + 项目中心

---

## 一、迭代目标

在现有基础上，新增两个功能模块，并重构应用 UI：

- **开发者工具箱**（Toolbox）：5 个离线开发常用工具，纯前端计算
- **项目中心**（Projects）：整合项目管理 + 项目列表 + 项目体检，一张页面完成所有项目操作

---

## 二、总体架构变更

```
现有架构                              本次新增 / 变更
─────────────────────────────       ─────────────────────────────
Main Process (Electron)             Main Process 新增
├── services/                       ├── services/
│   ├── db.service.ts               │   └── health.service.ts ← NEW
│   └── git.service.ts              │       依赖扫描、分支分析、
├── ipc/                            │       代码规模统计
│   ├── database.ts                 ├── ipc/
│   ├── git.ts                      │   └── health.ts ← NEW
│   └── project.ts                  │

Renderer Process (React)            Renderer Process 变更
├── pages/                          ├── pages/
│   ├── Dashboard.tsx               │   ├── Toolbox.tsx ← NEW
│   ├── Commits.tsx                 │   └── Projects.tsx ← NEW
│   └── Settings.tsx ──→ 精简       │       (合并项目列表+管理+体检)
                                    │   ├── Settings.tsx 变更
                                    │   │   移除项目列表，仅保留身份管理
                                    ├── components/
                                    │   ├── Toolbox/ ← NEW (5个工具)
                                    │   └── Projects/ ← NEW
                                    │       ├── ProjectCard.tsx
                                    │       └── ProjectHealthPanel.tsx
                                    │
                                    Sidebar 变更 ← NEW
                                    │   移除动态项目列表
                                    │   新增「项目」和「工具」入口

Preload (bridge)                    Preload 新增
└── index.ts                        └── healthAPI (3个IPC通道) ← NEW

数据库 (SQLite)                     无新增表，健康数据实时计算
```

### 路由变更

| 路由 | 页面 | 说明 |
|------|------|------|
| `/` | Dashboard.tsx | 不变 |
| `/commits` | Commits.tsx | 不变 |
| `/commits/:project` | Commits.tsx | 不变 |
| `/projects` | Projects.tsx | **NEW** — 合并项目列表 + 管理 + 体检 |
| `/tools` | Toolbox.tsx | **NEW** — 开发者工具箱 |
| `/tools/:toolId` | Toolbox.tsx | 直接跳转到指定工具 |
| `/settings` | Settings.tsx | **变更** — 移除项目列表，仅保留身份管理 |
| ~~`/health`~~ | ~~Health.tsx~~ | **移除** — 合并进 `/projects` |

### Sidebar 导航变更

```
V1 (现在)                        V2 (变更后)
───────────                      ───────────
仪表盘 /                         仪表盘 /
提交记录 /commits                 提交记录 /commits
── 项目 ──                       ────────────
项目1 /commits/project1          项目   /projects      ← NEW (合并入口)
项目2 /commits/project2          工具   /tools          ← NEW
项目3 /commits/project3          ────────────
── ──── ──                       设置   /settings       ← 精简
设置 /settings
```

**关键变化**：
- Sidebar 不再展示动态项目列表（节点数量不固定导致导航不稳定）
- 新增两个固定菜单项：「项目」「工具」
- Settings 移除「项目管理」区块，仅保留「身份管理」
- AddProjectModal 从 Sidebar 按钮触发 → 改为 Projects 页面内触发

---

## 三、功能详细设计：项目中心（Projects）

合并原有「项目管理 + 项目列表」与新「项目体检」，统一为一张卡片网格页面。

### 3.1 页面布局

```
┌──────────────────────────────────────────────────────────┐
│  项目中心                        [扫描全部]  [+ 添加项目]   │
│                                                          │
│  ┌──────────────┐  ┌──────────────┐  ┌──────────────┐   │
│  │ 项目 A       │  │ 项目 B       │  │ 项目 C       │   │
│  │              │  │              │  │              │   │
│  │ 健康分 82    │  │ 健康分 65    │  │ 健康分 91    │   │
│  │ ████████░░  │  │ ██████░░░░  │  │ █████████░  │   │
│  │              │  │              │  │              │   │
│  │ 最近: 2小时前 │  │ 最近: 昨天   │  │ 最近: 3天前  │   │
│  │ 12 commits   │  │ 8 commits   │  │ 45 commits  │   │
│  │              │  │              │  │              │   │
│  │   [删除]     │  │   [删除]     │  │   [删除]     │   │
│  └──────────────┘  └──────────────┘  └──────────────┘   │
│                                                          │
│  ┌──────────────┐  ┌──────────────┐  ┌──────────────┐   │
│  │ 项目 D       │  │ 项目 E       │  │   + 添加项目  │   │
│  │              │  │              │  │              │   │
│  │ 健康分 73    │  │ 健康分 88    │  │   点击扫描    │   │
│  │ ███████░░░  │  │ ████████░░  │  │   或拖拽目录   │   │
│  │              │  │              │  │              │   │
│  │ 最近: 1周前  │  │ 最近: 5分钟前 │  │              │   │
│  └──────────────┘  └──────────────┘  └──────────────┘   │
└──────────────────────────────────────────────────────────┘
```

卡片网格，每行 3~4 列（自适应）。最后一张固定为"添加项目"入口卡片。点击项目卡片 → 下方展开体检详情面板。

### 3.2 项目卡片内容

| 区域 | 内容 | 说明 |
|------|------|------|
| 顶部 | 项目名称（大字体） | 取目录名 |
| 第二行 | 本地路径（小字体，灰色，超出省略） | 只读展示 |
| 健康区 | 健康分 + 进度条（颜色按分数变化） | ≥80 绿 / 60-79 橙 / <60 红 |
| 底栏 | 最近提交相对时间 + 总提交数 | 来自 commits 表聚合 |
| 悬停 | 右下角浮出红色「删除」按钮 | 点击弹确认框，级联删除 |

### 3.3 体检面板（点击卡片展开）

点击某张项目卡片后，在卡片网格下方展开一个详情区域：

```
┌──────────────────────────────────────────────────────────┐
│  项目 A · 体检详情                        [收起] [重新扫描] │
├────────────┬────────────┬───────────────────────────────┤
│  Tab: 依赖  │  Tab: 规模  │  Tab: 分支                     │
├────────────┴────────────┴───────────────────────────────┤
│                                                            │
│  [H1 / H2 / H3 的具体表格/图表内容，按选中Tab切换]           │
│                                                            │
└──────────────────────────────────────────────────────────┘
```

三个 Tab 对应三个扫描维度，点击切换。详情面板下方有「收起」按钮回到卡片视图。

### 3.4 健康评分规则

| 维度 | 权重 | 评分依据 |
|------|------|----------|
| 依赖健康 | 50% | 过期程度、版本一致性、已知漏洞数量 |
| 代码规模 | 25% | 增长率合理性（不是越大越好，但零增长警示） |
| 分支健康 | 25% | 长期未合并分支数量（>30天）+ 缺失主分支保护 |

健康分 = Σ(各维度得分 × 权重)，每项满分 100。首次未扫描时显示「—」而非 0 分。

### 3.5 扫描项详解

#### H1. 依赖健康扫描

**数据采集：**

1. 读取每个项目的 `package.json`
2. 解析 `dependencies` + `devDependencies`
3. 对每个依赖，本地比对规则（纯离线，不需要联网）：
   - 语义化版本偏差：当前版本 vs `^`/`~` 范围的上限差距
   - 跨项目版本一致性：同一个包在不同项目中版本是否一致

**主进程实现（health.service.ts）：**

```typescript
async function scanDependencies(projectPaths: string[]): Promise<DepScanResult[]> {
  const results = [];
  for (const projectPath of projectPaths) {
    const pkgJson = JSON.parse(fs.readFileSync(path.join(projectPath, 'package.json')));
    const deps = { ...pkgJson.dependencies, ...pkgJson.devDependencies };
    results.push({ projectPath, deps, issues: [...] });
  }
  return results;
}
```

**展示表格：**

| 列 | 内容 |
|----|------|
| 依赖名 | 包名 |
| 当前版本 | 实际安装版本 |
| 期望版本 | caret/tilde 范围上限 |
| 状态 | 最新 / 落后小版本 / 落后大版本 / 跨项目不一致 |
| 建议 | 操作建议文字 |

---

#### H2. 代码规模趋势

**数据采集（基于已有 git 数据）：**

从 `commits` 表的 `insertions`、`deletions` 字段和 `commit_files` 表聚合计算：

- **周级维度**：过去 12 周的周增/删行数、周提交数
- **文件数增长**：从最早 commit 到最新的文件数变化
- **净增行数** = insertions - deletions

**展示（ECharts）：**

- 代码规模折线图：X 轴 = 周，Y 轴 = 新增行数（绿）/ 删除行数（红）
- 统计卡片：总文件数、净代码行数、近 30 天活跃度

---

#### H3. 分支健康分析

**数据采集（Git 命令）：**

```bash
git for-each-ref --format='%(refname:short)|%(committerdate:iso8601)' refs/heads/
git branch --merged main   # 或 master
```

**分析维度：**

| 维度 | 检查内容 |
|------|---------|
| 长期分支 | 最后提交 > 30 天且未合并 → "僵尸分支" |
| 已合并未删除 | 已合并到主分支但本地分支未删除 |
| 分支数量 | 总数 > 20 触发提醒 |
| 主分支保护 | 是否存在 main/master |

**展示表格：**

| 列 | 内容 |
|----|------|
| 分支名 | 完整名称 |
| 最后提交 | 日期 + 相对时间 |
| 状态 | 活跃 / 已合并待删除 / 僵尸分支 |
| 操作建议 | "建议删除" / "建议合并" / "正常" |

### 3.6 IPC 通道设计

新增 `healthAPI`，在 preload 中暴露：

```typescript
healthAPI: {
  scanAll: (projectPaths: string[]) => Promise<ScanReport>;
  scanDependencies: (projectPaths: string[]) => Promise<DepScanResult[]>;
  scanBranches: (projectPath: string) => Promise<BranchInfo[]>;
}
```

**主进程 IPC handler（ipc/health.ts）：**

```typescript
ipcMain.handle('health:scan-all', async (_event, projectPaths: string[]) => {
  const results = await Promise.all(
    projectPaths.map(p => healthService.scanProject(p))
  );
  return results;
});

ipcMain.handle('health:scan-dependencies', async (_event, paths: string[]) => {
  return healthService.scanDependencies(paths);
});

ipcMain.handle('health:scan-branches', async (_event, projectPath: string) => {
  return healthService.scanBranches(projectPath);
});
```

### 3.7 操作交互

| 操作 | 入口 | 行为 |
|------|------|------|
| 添加项目 | 顶部 [+ 添加项目] 按钮 或 末尾 [+] 卡片 | 弹出 AddProjectModal（复用现有组件） |
| 删除项目 | 卡片悬停时右下角红色按钮 | 确认弹窗 → 级联删除 |
| 全量扫描 | 顶部 [扫描全部] 按钮 | 并行扫描所有项目，卡片健康分逐个更新 |
| 单项目扫描 | 体检面板内 [重新扫描] 按钮 | 仅重新扫描当前项目 |
| 展开/收起 | 点击卡片（非删除按钮区域） | 下方展开体检面板 / 再次点击收起 |
| 项目导航 | 双击卡片 | 跳转到 `/commits/:project` 查看提交记录 |

---

## 四、功能详细设计：工具箱

### 4.1 整体布局

```
┌──────────────────────────────────────────────┐
│  [工具列表 Sidebar]    │  [工具工作区]          │
│                        │                       │
│  ★ 收藏               │  ┌─────────────────┐  │
│    ├ JSON 格式化        │  │                 │  │
│    ├ 时间戳转换          │  │   当前工具       │  │
│    └ 正则测试器          │  │   交互界面       │  │
│                        │  │                 │  │
│  ─ 文本处理            │  │                 │  │
│    ├ JSON 格式化        │  │                 │  │
│    └ 正则测试器          │  └─────────────────┘  │
│                        │                       │
│  ─ 编码转换            │  (右侧占大部分空间)    │
│    └ Base64 编解码       │                       │
│                        │                       │
│  ─ 视觉工具            │                       │
│    └ 渐变背景生成        │                       │
│                        │                       │
└──────────────────────────────────────────────┘
```

左侧工具列表支持"收藏/取消收藏"（存 electron-store），收藏的工具置顶显示。

### 4.2 工具清单

#### T1. JSON 格式化/校验

| 属性 | 值 |
|------|-----|
| **输入** | 多行文本（原始 JSON 字符串） |
| **功能** | 格式化缩进、压缩、语法校验（红色标注错误位置） |
| **输出** | 格式化后的 JSON 代码块（可一键复制） |
| **依赖** | `JSON.parse` / `JSON.stringify`，无外部库 |
| **UI 要点** | 左输入右输出分栏；错误时输入框底部红色提示错误行号和原因 |

#### T2. 正则测试器

| 属性 | 值 |
|------|-----|
| **输入** | 正则表达式 + 测试文本 + flags（g/i/m/s/u） |
| **功能** | 实时匹配，匹配结果高亮标注 |
| **输出** | 匹配结果列表（位置、内容），分组捕获展示 |
| **依赖** | `RegExp` 原生 API |
| **UI 要点** | 上方输入正则和 flags，大文本框输入测试文本，结果区域黄色高亮 |

#### T3. 时间戳转换

| 属性 | 值 |
|------|-----|
| **输入** | Unix 时间戳（秒/毫秒）或自然日期时间 |
| **功能** | 双向转换，支持时区选择（UTC / 本地） |
| **输出** | 所有常见格式：ISO 8601、YYYY-MM-DD HH:mm:ss、Unix秒、Unix毫秒 |
| **依赖** | `dayjs`（已有依赖） |
| **UI 要点** | 输入框 + 时区下拉 + 当前时间快捷按钮 + 动态显示所有格式 |

#### T4. Base64 编解码

| 属性 | 值 |
|------|-----|
| **输入** | 原始文本 或 Base64 字符串 |
| **功能** | 双向：编码 → Base64 / 解码 → 原始文本 |
| **输出** | 对应格式结果，防错处理（解码失败提示） |
| **依赖** | `btoa` / `atob` 原生 API |
| **UI 要点** | Tab 切换"编码/解码"模式，输入框 + 一键复制 |

#### T5. 渐变背景生成器

| 属性 | 值 |
|------|-----|
| **功能** | 一键生成多套渐变配色方案，卡片式预览展示 |
| **生成策略** | 随机组合：线性渐变（`linear-gradient`）方向 + 2~3 个随机色值 |
| **输出** | 每个渐变卡片下方显示完整 CSS 代码（`background: linear-gradient(...)`） |
| **交互** | 点击任意卡片 → 复制该渐变的 CSS 代码到剪贴板，Toast 提示"已复制" |
| **刷新** | 顶部"换一批"按钮 → 重新随机生成 8~12 个新渐变 |
| **依赖** | 纯 JS 随机 + HSL 色相空间算法，无需外部库 |
| **UI 要点** | 3~4 列网格布局，每张卡片高度 ~120px 展示渐变效果 + 底部半透明黑色区域显示 CSS 代码片段；点击波纹动效 |

**颜色生成算法（HSL 空间）：**

```typescript
function randomGradient(): string {
  const hue1 = Math.floor(Math.random() * 360);
  const hue2 = (hue1 + 30 + Math.floor(Math.random() * 60)) % 360; // 邻近色或对比色
  const angle = [0, 45, 90, 135, 180, 225, 270, 315][Math.floor(Math.random() * 8)];
  return `linear-gradient(${angle}deg, hsl(${hue1}, 70%, 60%), hsl(${hue2}, 70%, 60%))`;
}
```

方向池：`to right`、`to bottom`、`to bottom right`、`to top left`、`135deg`、`225deg` 等。后续可扩展三色渐变、径向渐变（`radial-gradient`）。

### 4.3 工具箱技术说明

- **全部在前端完成计算**，不需要主进程 IPC，零外部依赖
- 使用 Ant Design 的 `Input.TextArea`、`Button`、`Segmented`、`message` 等组件
- 每个工具用一个独立 React 组件，由 Toolbox.tsx 根据路由动态加载
- 工具收藏状态存 electron-store，通过 `window.electronAPI.store` 读写
- 渐变背景生成器使用 HSL 色相空间随机算法，保证生成的颜色协调不刺眼

---

---

## 五、新增依赖

工具箱全部使用原生 API（`JSON`、`RegExp`、`crypto.randomUUID`、Web Crypto API、`dayjs`），**无任何额外 npm 依赖**。

---

## 六、开发阶段划分

### Phase 1：工具箱（全部 5 个工具）

**优先级最高，可单独发布**

| 工具 | 预估工作量 |
|------|----------|
| JSON 格式化/校验 | 1h |
| 时间戳转换 | 1h |
| Base64 编解码 | 0.5h |
| 正则测试器 | 1.5h |
| 渐变背景生成器 | 1.5h |
| Toolbox 壳（布局 + 路由 + 收藏） | 3h |
| **小计** | **~8.5h** |

### Phase 2：项目中心（含体检）

| 功能 | 预估工作量 | 依赖 |
|------|----------|------|
| health.service.ts 主进程服务 | 2h | - |
| IPC handler + preload 注册 | 1h | health.service |
| Projects.tsx 页面 + 卡片网格布局 | 3h | - |
| ProjectCard 组件（健康分、操作按钮） | 2h | - |
| ProjectHealthPanel 组件（3 Tab + 表格/图表） | 3h | IPC |
| H1 依赖健康扫描 UI | 2h | IPC |
| H2 代码规模趋势 + ECharts | 2h | 已有 commits 表 |
| H3 分支健康分析 UI | 2h | git 命令 |
| Sidebar 重构（移除项目列表 + 新菜单） | 1.5h | - |
| Settings 精简（移除项目表格） | 0.5h | - |
| AddProjectModal 入口迁移（Sidebar → 项目页） | 0.5h | - |
| **小计** | **~19.5h** | |

### Phase 3：打磨

| 项目 | 预估工作量 |
|------|----------|
| 全部工具的 Toast "已复制" 反馈 | 0.5h |
| 工具快捷键（如粘贴完自动格式化） | 1h |
| 体检扫描结果缓存（避免重复扫描） | 1h |
| 界面微调 + 暗色模式适配 | 2h |
| **小计** | **~4.5h** |

**总预估：~32.5 小时**

---

## 七、风险与注意事项

| 风险 | 缓解措施 |
|------|----------|
| 分支分析依赖 git 命令 | 在 git.service.ts 已有 git 执行能力，复用即可 |

---

## 八、与现有功能的关系

```
                    现有功能                  V2 变更
                  ────────────             ────────────
Dashboard ──────→ 总览统计                  ← 代码规模趋势数据 (H2)
Commits ────────→ 提交浏览 + 报告            ← (项目卡片双击可跳转)
Projects ───────→ (新增)                   卡片式项目管理 + 三维体检
Toolbox ────────→ (新增)                    5个离线开发工具
Settings ───────→ 项目/身份管理              → 精简为仅身份管理
```

**需要修改的现有文件**：

| 文件 | 变更内容 |
|------|----------|
| App.tsx | 添加 `/projects` 和 `/tools` 路由，移除 `/health` |
| Sidebar.tsx | 移除动态项目列表，添加固定「项目」「工具」菜单项 |
| Settings.tsx | 移除项目管理区块（表格 + 删除操作） |
| AddProjectModal.tsx | 触发入口从 Sidebar 改为 Projects 页面 |

**新增文件**：

| 文件 | 说明 |
|------|------|
| `pages/Projects.tsx` | 项目中心页面 |
| `pages/Toolbox.tsx` | 工具箱页面 |
| `components/Projects/ProjectCard.tsx` | 项目卡片 |
| `components/Projects/ProjectHealthPanel.tsx` | 体检详情面板（含 3 个 Tab） |
| `components/Toolbox/*.tsx` | 5 个工具组件 |
| `services/health.service.ts` | 主进程健康扫描服务 |
| `ipc/health.ts` | IPC 通道注册 |

---

## 九、待确认事项

- [ ] 工具箱是否需要**全局快捷键唤起**（类似 Raycast 的 `Cmd+Space`）？如是，需额外设计托盘快捷键注册
- [x] 项目体检的依赖联网检查是否做？ → **已确认：先做本地版**，仅语义化版本分析 + 跨项目一致性对比
- [ ] 健康分阈值的颜色映射：≥80 绿色 / 60-79 橙色 / <60 红色？还是其他标准？
