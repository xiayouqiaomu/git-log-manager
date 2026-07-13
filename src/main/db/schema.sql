-- Git Log Manager 数据库 Schema
-- 版本: 1.2.0

-- 项目表
CREATE TABLE IF NOT EXISTS projects (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  name        TEXT NOT NULL,
  path        TEXT NOT NULL UNIQUE,
  remote_url  TEXT,
  added_at    DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at  DATETIME DEFAULT CURRENT_TIMESTAMP,
  last_sync_time DATETIME,
  current_branch TEXT
);

CREATE INDEX IF NOT EXISTS idx_projects_path ON projects(path);

-- 提交缓存表
CREATE TABLE IF NOT EXISTS commits (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  project_id   INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  hash         TEXT NOT NULL,
  short_hash   TEXT NOT NULL,
  author_name  TEXT NOT NULL,
  author_email TEXT NOT NULL,
  message      TEXT NOT NULL,
  date         DATETIME NOT NULL,
  is_merge     INTEGER DEFAULT 0,
  files_changed INTEGER DEFAULT 0,
  insertions   INTEGER DEFAULT 0,
  deletions    INTEGER DEFAULT 0,
  branch       TEXT,
  UNIQUE(project_id, hash)
);

CREATE INDEX IF NOT EXISTS idx_commits_date ON commits(date DESC);
CREATE INDEX IF NOT EXISTS idx_commits_project ON commits(project_id, date DESC);
CREATE INDEX IF NOT EXISTS idx_commits_author ON commits(author_name, author_email);

-- 提交改动文件表
CREATE TABLE IF NOT EXISTS commit_files (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  commit_id    INTEGER NOT NULL REFERENCES commits(id) ON DELETE CASCADE,
  file_path    TEXT NOT NULL,
  status       TEXT NOT NULL,
  additions    INTEGER DEFAULT 0,
  deletions    INTEGER DEFAULT 0
);

CREATE INDEX IF NOT EXISTS idx_commit_files_commit ON commit_files(commit_id);

-- 文字片段表
CREATE TABLE IF NOT EXISTS snippets (
  id          TEXT PRIMARY KEY,
  title       TEXT,
  content     TEXT NOT NULL,
  category    TEXT DEFAULT '文本',
  pinned      INTEGER DEFAULT 0,
  copy_count  INTEGER DEFAULT 0,
  created_at  DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at  DATETIME DEFAULT CURRENT_TIMESTAMP,
  last_used_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_snippets_pinned ON snippets(pinned DESC, last_used_at DESC);

-- 用户身份表
CREATE TABLE IF NOT EXISTS identities (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  name        TEXT NOT NULL,
  email       TEXT NOT NULL,
  is_active   INTEGER DEFAULT 1,
  UNIQUE(name, email)
);
