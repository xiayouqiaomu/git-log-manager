# Git Log Manager — 设计文档

## 项目概述

Git Log Manager 是一个基于 Electron + React + TypeScript 的桌面应用，用于**集中管理多个本地 Git 仓库的提交记录**。提供可视化仪表盘、提交浏览筛选、以及基于关键词分类的周报/月报自动生成功能。

---

## 技术栈

| 层级 | 技术 | 说明 |
|------|------|------|
| 桌面框架 | Electron ^33 | 跨平台桌面窗口、系统托盘、原生对话框 |
| 前端框架 | React 18 + TypeScript | 渲染进程 UI |
| 路由 | react-router-dom ^6.28 | 前端 Hash 路由 |
| UI 组件库 | Ant Design ^5.22 | 表格、Modal、按钮、通知等 |
| 图表 | ECharts ^5.5 | 柱状图、饼图 |
| 状态管理 | React useState / useEffect | 页面内状态，无全局状态库 |
| 本地数据库 | better-sqlite3 ^11.1 | 同步 SQLite，WAL 模式 |
| Git 操作 | simple-git ^3.27 | 执行 git log / git remote 等命令 |
| 日期处理 | dayjs ^1.11 | 相对时间格式化 |
| 持久存储 | electron-store ^8.1 | 窗口位置等用户偏好 |
| 构建工具 | Vite ^6 + electron-builder | 渲染进程打包 + 应用分发 |

---

## 系统架构

```
┌──────────────────────────────────────────────────────────┐
│                     Electron Main Process                │
│                                                          │
│  ┌──────────┐  ┌──────────────┐  ┌───────────────────┐  │
│  │ index.ts │  │ ipc/         │  │ services/         │  │
│  │          │  │  database.ts │  │  db.service.ts    │  │
│  │ 窗口管理  │  │  git.ts      │──│  git.service.ts   │  │
│  │ 系统托盘  │  │  project.ts  │  │                   │  │
│  │ 模块加载  │  │              │  └───────────────────┘  │
│  └──────────┘  └──────────────┘           │              │
│                                            ▼              │
│                              ┌──────────────────────┐    │
│                              │ SQLite DB (data/)    │    │
│                              │  projects / commits  │    │
│                              │  commit_files /      │    │
│                              │  identities          │    │
│                              └──────────────────────┘    │
└───────────────┬──────────────────────────────────────────┘
                │  IPC (contextBridge)
┌───────────────▼──────────────────────────────────────────┐
│                     Preload (bridge)                      │
│  windowAPI / storeAPI / gitAPI / projectAPI / dbAPI      │
└───────────────┬──────────────────────────────────────────┘
                │  window.electronAPI
┌───────────────▼──────────────────────────────────────────┐
│                   Renderer Process (React)                │
│                                                          │
│  ┌─────────────────────────────────────────────────┐    │
│  │  App.tsx (Layout + Routes)                       │    │
│  │  ┌──────────┐  ┌────────────┐  ┌───────────┐   │    │
│  │  │ TitleBar │  │  Sidebar   │  │ Content   │   │    │
│  │  │ 窗口控制  │  │  导航菜单   │  │ 页面路由   │   │    │
│  │  └──────────┘  └────────────┘  └───────────┘   │    │
│  └─────────────────────────────────────────────────┘    │
│                                                          │
│  Pages: Dashboard  |  Commits  |  Settings                │
│  Components: AddProjectModal  |  EChart  |  CommitCard   │
└──────────────────────────────────────────────────────────┘
```

### 进程间通信 (IPC)

渲染进程通过 `contextBridge.exposeInMainWorld` 暴露的 `window.electronAPI` 调用主进程功能。共 **21 个 API**，分布在 5 个类别：

| 类别 | API 数量 | 主要功能 |
|------|---------|----------|
| 窗口控制 | 5 | 最小化/最大化/关闭/状态查询/状态监听 |
| 存储 | 3 | electron-store 的 get/set/delete |
| Git 操作 | 4 | 扫描仓库、添加项目、获取提交、获取文件变更 |
| 项目管理 | 5 | 增删查、刷新、全量同步 |
| 数据库 | 2 | 直接 SQL 查询/执行 |
| 系统 | 2 | 外部链接、目录选择 |

---

## 数据库设计

数据库文件位于 `data/git-log-manager.db`，使用 WAL 模式。共 4 张表：

### 表结构

```sql
-- 项目表：管理所有已添加的 Git 仓库
CREATE TABLE projects (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  name        TEXT NOT NULL,           -- 项目名（取目录名）
  path        TEXT NOT NULL UNIQUE,    -- 本地绝对路径
  remote_url  TEXT,                    -- Git remote origin url
  added_at    DATETIME,               -- 添加时间
  updated_at  DATETIME,               -- 最后更新时间
  last_sync_time DATETIME             -- 最后同步时间（增量判断依据）
);

-- 提交表：缓存所有提交记录
CREATE TABLE commits (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  project_id    INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  hash          TEXT NOT NULL,
  short_hash    TEXT NOT NULL,         -- 前 7 位
  author_name   TEXT NOT NULL,
  author_email  TEXT NOT NULL,
  message       TEXT NOT NULL,
  date          DATETIME NOT NULL,
  is_merge      INTEGER DEFAULT 0,
  files_changed INTEGER DEFAULT 0,    -- 变更文件数（来自 --numstat）
  insertions    INTEGER DEFAULT 0,    -- 新增行数
  deletions     INTEGER DEFAULT 0,    -- 删除行数
  UNIQUE(project_id, hash)
);

-- 文件变更表：每个提交的文件级变更详情
CREATE TABLE commit_files (
  id        INTEGER PRIMARY KEY AUTOINCREMENT,
  commit_id INTEGER NOT NULL REFERENCES commits(id) ON DELETE CASCADE,
  file_path TEXT NOT NULL,
  status    TEXT NOT NULL,             -- added / modified / deleted
  additions INTEGER DEFAULT 0,
  deletions INTEGER DEFAULT 0
);

-- 身份表：用于识别"本人"提交
CREATE TABLE identities (
  id        INTEGER PRIMARY KEY AUTOINCREMENT,
  name      TEXT NOT NULL,
  email     TEXT NOT NULL,
  is_active INTEGER DEFAULT 1,
  UNIQUE(name, email)
);
```

### 索引

- `idx_projects_path` — 按路径快速查找项目
- `idx_commits_date` — 按日期范围筛选提交
- `idx_commits_project` — 按项目查询提交
- `idx_commits_author` — 按作者筛选提交
- `idx_commit_files_commit` — 按 commit_id 关联文件

### 数据流

```
添加项目 → git log --numstat → commits + commit_files 批量写入
     ↓
刷新数据 → 按 last_sync_time 增量查询 → 仅拉取新提交
     ↓
仪表盘   → 聚合 SQL 查询（COUNT / GROUP BY / DATE 筛选）
     ↓
提交列表 → 多条件组合 SQL 查询（project / author / date / keyword）
```

---

## 功能模块

### 1. 仪表盘 (`/`)

**Dashboard.tsx** — 数据总览页面

- **4 个统计卡片**：总提交数、本周提交、管理项目数、年度活跃天数
- **近 14 天提交趋势图**（ECharts 柱状图）
- **项目分布饼图**（ECharts 环形图）
- **最近 10 条提交列表**（可展开查看详情，标注是否为"本人"提交）

数据通过 7 个并行 SQL 查询一次性加载，通过 `identities` 表比对 author 判断"本人"。

### 2. 提交记录 (`/commits`、`/commits/:project`)

**Commits.tsx** — 提交浏览与报告生成

**筛选功能**（多条件组合）：
- 项目筛选：全部 or 指定项目
- 时间筛选：全部 / 今天 / 本周 / 本月
- 作者筛选：全部 / 仅本人
- 关键词搜索：模糊匹配 commit message

**数据同步**：
- 顶部"刷新数据"按钮 → `syncAllProjects()` → 增量拉取所有项目的远程新提交

**报告生成**：
- 基于 `classifyCommit` 算法对提交消息进行关键词匹配分类：

| 分类 | 关键词规则 |
|------|-----------|
| 新增 | feat / feature / add / new / 新增 / 添加 / 增加 / 实现 |
| 修复 | fix / bug / hotfix / repair / 修复 / 修正 / 解决 |
| 优化 | refactor / optimize / perf / improve / style / chore / 重构 / 优化 / 改进 / 整理 |
| 其他 | 以上不匹配 |

- 按项目分组 → 按类型统计 → 生成 HTML 报告 → Modal 预览
- **一键复制**：使用 Clipboard API 同时写入 `text/html` 和 `text/plain`

### 3. 设置 (`/settings`)

**Settings.tsx** — 应用配置管理

- **身份管理**：添加/删除 Git 身份；自动检测 `~/.gitconfig` 中的全局 user.name / user.email
- **项目管理**：查看已添加项目列表（名称、路径）；删除项目（级联删除数据库中的 commits 和 commit_files）
- 删除项目后触发全局 `project-changed` 事件，通知 Sidebar 自动刷新

### 4. 项目添加（AddProjectModal）

**AddProjectModal.tsx** — 批量添加 Git 仓库

- 选择目录 → 递归扫描子目录中的 `.git` 文件夹
- 显示扫描结果（名称、路径、remote URL 标签）
- 支持全选/单选（Checkbox）
- 批量添加选中项目，首次自动导入近 2 个月提交记录

---

## 组件树

```
App.tsx
├── TitleBar                  # 无边框窗口自定义标题栏
│   ├── Logo + 应用名称
│   └── 最小化 / 最大化还原 / 关闭按钮
├── Sidebar                   # 侧边导航栏（可折叠）
│   ├── 固定菜单项
│   │   ├── 仪表盘 /
│   │   ├── 提交记录 /commits
│   │   └── 设置 /settings
│   ├── ProjectList           # 动态项目列表（子组件）
│   └── 添加项目按钮 → AddProjectModal
│
├── Content (Routes)
│   ├── Dashboard.tsx
│   │   ├── StatCard × 4      # 内联组件
│   │   ├── EChart × 2        # 趋势图 + 饼图
│   │   └── CommitListItem × N # 内联组件
│   │
│   ├── Commits.tsx
│   │   ├── 筛选工具栏（Select + DatePicker + Search）
│   │   ├── 刷新数据按钮
│   │   ├── 生成报告按钮
│   │   ├── CommitCard × N     # 内联组件
│   │   └── Modal（报告预览）
│   │
│   └── Settings.tsx
│       ├── 身份管理区块（Table + Modal）
│       └── 项目管理区块（Table）
│
└── AddProjectModal（Portal，多页面复用）
    ├── 目录选择器
    ├── 扫描结果列表（Checkbox + 项目信息）
    └── 批量添加按钮
```

---

## 关键设计决策

| 决策 | 说明 |
|------|------|
| **同步 SQLite** | better-sqlite3 同步 API，无需处理异步回调，代码简洁 |
| **WAL 模式** | 读写并发性能更好 |
| **数据目录** | 存放在 `data/` 而非 Electron userData，避免权限问题 |
| **合并 git 命令** | `git log --numstat` 一次获取提交+文件变更，避免 N+1 问题 |
| **增量同步** | 根据 `last_sync_time` 字段判断，有历史则增量拉取 |
| **首次仅 2 个月** | 避免首次导入过慢，历史数据价值递减 |
| **批量事务写入** | `db.transaction()` 包裹批量 INSERT，大幅提升写入速度 |
| **无全局状态库** | 页面状态用 useState，跨组件通信用 CustomEvent |
| **富文本复制** | Clipboard API 替代了 4 种导出格式，更轻量 |
| **无 AI 依赖** | 使用关键词正则匹配替代 LLM 分类，离线可用 |
| **无边框窗口** | 自定义 TitleBar，最大化/minimize/close 通过 IPC 通信 |
| **系统托盘** | 最小化到托盘，支持"打开窗口"和"退出"菜单 |

---

## 项目目录结构

```
git-log-manager/
├── package.json                  # 依赖与脚本
├── tsconfig.json                 # 渲染进程 TS 配置
├── tsconfig.main.json            # 主进程 TS 配置
├── tsconfig.preload.json         # Preload TS 配置
├── vite.config.ts                # Vite 构建配置
├── electron-builder.yml          # 安装包构建配置
├── data/                         # 运行时数据（SQLite DB）
│   └── git-log-manager.db
├── scripts/
│   └── dev-electron.js           # 开发模式 Electron 启动器
├── src/
│   ├── main/                     # 主进程
│   │   ├── index.ts              # 入口：窗口、托盘、IPC 加载
│   │   ├── db/
│   │   │   └── schema.sql        # 数据库 DDL
│   │   ├── services/
│   │   │   ├── db.service.ts     # SQLite 操作封装
│   │   │   └── git.service.ts    # Git 扫描/导入/同步
│   │   └── ipc/
│   │       ├── database.ts       # db:query / db:execute
│   │       ├── git.ts            # git 相关 IPC 处理器
│   │       └── project.ts        # project 相关 IPC 处理器
│   ├── preload/
│   │   └── index.ts              # contextBridge API 暴露
│   └── renderer/                 # 渲染进程
│       ├── index.html            # HTML 入口
│       └── src/
│           ├── main.tsx          # React 入口（HashRouter）
│           ├── App.tsx           # 根组件（布局 + 路由）
│           ├── pages/
│           │   ├── Dashboard.tsx
│           │   ├── Commits.tsx
│           │   └── Settings.tsx
│           ├── components/
│           │   ├── Layout/
│           │   │   ├── TitleBar.tsx
│           │   │   └── Sidebar.tsx
│           │   ├── Charts/
│           │   │   └── EChart.tsx
│           │   └── Project/
│           │       └── AddProjectModal.tsx
│           └── styles/
│               ├── theme.ts       # Ant Design 主题
│               └── global.css     # 全局样式
```

---

## 开发指南

### 启动开发环境

```bash
npm run dev
# 编译主进程 TS → 启动 Vite (port 3000) → 启动 Electron
```

### 构建生产版本

```bash
npm run build   # 完整构建
npm run pack    # 打包为可分发目录
npm run dist    # 打包为安装程序
```

### 环境注意事项

- `ELECTRON_RUN_AS_NODE=1` 必须在启动 Electron 前清除（由 `scripts/dev-electron.js` 处理）
- 数据库存放在项目 `data/` 目录而非 Electron `userData`，避免沙箱权限问题
- `better-sqlite3` 原生模块需与 Electron 版本匹配，运行 `npm run rebuild` 重新编译
