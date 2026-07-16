import Database from 'better-sqlite3';
import * as path from 'path';
import * as fs from 'fs';
import * as electron from 'electron';

const app = electron.app || (electron as any).default.app;

// Resolve a writable directory for the database file.
// Prefer Electron's userData path; fall back to a local `data` directory
// if the userData path is not writable (e.g. sandboxed environments).
function resolveDbDir(): string {
  const candidate = app?.getPath?.('userData');
  if (candidate) {
    try {
      if (!fs.existsSync(candidate)) {
        fs.mkdirSync(candidate, { recursive: true });
      }
      // Test writability by creating a temp file
      const testFile = path.join(candidate, '.write-test');
      fs.writeFileSync(testFile, 'ok');
      fs.unlinkSync(testFile);
      return candidate;
    } catch {
      // userData path not writable, fall through to local dir
    }
  }
  const localDir = path.join(process.cwd(), 'data');
  if (!fs.existsSync(localDir)) {
    fs.mkdirSync(localDir, { recursive: true });
  }
  return localDir;
}

const dbPath = path.join(resolveDbDir(), 'git-log-manager.db');

let db: Database.Database | null = null;

export function getDatabase(): Database.Database {
  if (!db) {
    const dbDir = path.dirname(dbPath);
    if (!fs.existsSync(dbDir)) {
      fs.mkdirSync(dbDir, { recursive: true });
    }

    db = new Database(dbPath);
    try {
      db.pragma('journal_mode = WAL');
    } catch {
      // WAL mode may fail on some filesystems; fall back to default journal mode
    }
    db.pragma('foreign_keys = ON');

    // Initialize schema
    const schemaPath = path.join(__dirname, '../db/schema.sql');
    if (fs.existsSync(schemaPath)) {
      const schema = fs.readFileSync(schemaPath, 'utf-8');
      db.exec(schema);
    } else {
      // Inline schema if file not found
      initSchema(db);
    }
  }
  return db;
}

function initSchema(database: Database.Database): void {
  const schema = `
    CREATE TABLE IF NOT EXISTS projects (
      id          INTEGER PRIMARY KEY AUTOINCREMENT,
      name        TEXT NOT NULL,
      path        TEXT NOT NULL UNIQUE,
      remote_url  TEXT,
      added_at    DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at  DATETIME DEFAULT CURRENT_TIMESTAMP,
      last_sync_time DATETIME
    );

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
      UNIQUE(project_id, hash)
    );

    CREATE TABLE IF NOT EXISTS commit_files (
      id           INTEGER PRIMARY KEY AUTOINCREMENT,
      commit_id    INTEGER NOT NULL REFERENCES commits(id) ON DELETE CASCADE,
      file_path    TEXT NOT NULL,
      status       TEXT NOT NULL,
      additions    INTEGER DEFAULT 0,
      deletions    INTEGER DEFAULT 0
    );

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

    CREATE TABLE IF NOT EXISTS identities (
      id          INTEGER PRIMARY KEY AUTOINCREMENT,
      name        TEXT NOT NULL,
      email       TEXT NOT NULL,
      is_active   INTEGER DEFAULT 1,
      UNIQUE(name, email)
    );
  `;
  database.exec(schema);

  // Migration: add last_sync_time column if missing (for existing databases)
  try {
    const cols = database.pragma('table_info(projects)') as { name: string }[];
    if (!cols.some(c => c.name === 'last_sync_time')) {
      database.exec('ALTER TABLE projects ADD COLUMN last_sync_time DATETIME');
    }
  } catch {
    // ignore migration errors
  }

  // Migration: add title and category columns to snippets if missing
  try {
    const snippetCols = database.pragma('table_info(snippets)') as { name: string }[];
    if (!snippetCols.some(c => c.name === 'title')) {
      database.exec('ALTER TABLE snippets ADD COLUMN title TEXT');
    }
    if (!snippetCols.some(c => c.name === 'category')) {
      database.exec('ALTER TABLE snippets ADD COLUMN category TEXT DEFAULT \'文本\'');
    }
  } catch {
    // ignore migration errors
  }

  // Migration: add branch column to commits if missing (v1.2.0)
  try {
    const commitCols = database.pragma('table_info(commits)') as { name: string }[];
    if (!commitCols.some(c => c.name === 'branch')) {
      database.exec('ALTER TABLE commits ADD COLUMN branch TEXT');
    }
  } catch {
    // ignore migration errors
  }

  // Migration: add current_branch column to projects if missing (v1.2.0)
  try {
    const projectCols = database.pragma('table_info(projects)') as { name: string }[];
    if (!projectCols.some(c => c.name === 'current_branch')) {
      database.exec('ALTER TABLE projects ADD COLUMN current_branch TEXT');
    }
  } catch {
    // ignore migration errors
  }
}

export function closeDatabase(): void {
  if (db) {
    db.close();
    db = null;
  }
}

// Project operations
export function addProject(name: string, projectPath: string, remoteUrl?: string): number {
  const database = getDatabase();
  const stmt = database.prepare(
    'INSERT OR REPLACE INTO projects (name, path, remote_url, updated_at) VALUES (?, ?, ?, CURRENT_TIMESTAMP)'
  );
  const result = stmt.run(name, projectPath, remoteUrl || null);
  return result.lastInsertRowid as number;
}

export function removeProject(id: number): void {
  const database = getDatabase();
  database.prepare('DELETE FROM projects WHERE id = ?').run(id);
}

export function listProjects(): any[] {
  const database = getDatabase();
  return database.prepare('SELECT * FROM projects ORDER BY name').all();
}

export function getProjectById(id: number): any {
  const database = getDatabase();
  return database.prepare('SELECT * FROM projects WHERE id = ?').get(id);
}

export function getProjectByPath(projectPath: string): any {
  const database = getDatabase();
  return database.prepare('SELECT * FROM projects WHERE path = ?').get(projectPath);
}

// Commit operations
export function upsertCommit(projectId: number, commit: {
  hash: string;
  shortHash: string;
  authorName: string;
  authorEmail: string;
  message: string;
  date: string;
  isMerge: boolean;
  filesChanged: number;
  insertions: number;
  deletions: number;
}): void {
  const database = getDatabase();
  const stmt = database.prepare(`
    INSERT OR REPLACE INTO commits
    (project_id, hash, short_hash, author_name, author_email, message, date, is_merge, files_changed, insertions, deletions)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  stmt.run(
    projectId,
    commit.hash,
    commit.shortHash,
    commit.authorName,
    commit.authorEmail,
    commit.message,
    commit.date,
    commit.isMerge ? 1 : 0,
    commit.filesChanged,
    commit.insertions,
    commit.deletions
  );
}

export function getCommits(projectId?: number, options?: {
  startDate?: string;
  endDate?: string;
  author?: string;
  keyword?: string;
  limit?: number;
  offset?: number;
}): any[] {
  const database = getDatabase();
  let sql = 'SELECT c.*, p.name as project_name, p.path as project_path FROM commits c JOIN projects p ON c.project_id = p.id WHERE 1=1';
  const params: any[] = [];

  if (projectId) {
    sql += ' AND c.project_id = ?';
    params.push(projectId);
  }
  if (options?.startDate) {
    sql += ' AND c.date >= ?';
    params.push(options.startDate);
  }
  if (options?.endDate) {
    sql += ' AND c.date < ?';
    params.push(options.endDate);
  }
  if (options?.author) {
    sql += ' AND (c.author_name LIKE ? OR c.author_email LIKE ?)';
    params.push(`%${options.author}%`, `%${options.author}%`);
  }
  if (options?.keyword) {
    sql += ' AND c.message LIKE ?';
    params.push(`%${options.keyword}%`);
  }

  sql += ' ORDER BY c.date DESC';

  if (options?.limit) {
    sql += ' LIMIT ?';
    params.push(options.limit);
    if (options?.offset) {
      sql += ' OFFSET ?';
      params.push(options.offset);
    }
  }

  return database.prepare(sql).all(...params);
}

export function getCommitById(commitId: number): any {
  const database = getDatabase();
  return database.prepare('SELECT * FROM commits WHERE id = ?').get(commitId);
}

export function getCommitByHash(projectId: number, hash: string): any {
  const database = getDatabase();
  return database.prepare('SELECT * FROM commits WHERE project_id = ? AND hash = ?').get(projectId, hash);
}

// Commit files operations
export function addCommitFile(commitId: number, file: {
  filePath: string;
  status: string;
  additions: number;
  deletions: number;
}): void {
  const database = getDatabase();
  const stmt = database.prepare(
    'INSERT OR REPLACE INTO commit_files (commit_id, file_path, status, additions, deletions) VALUES (?, ?, ?, ?, ?)'
  );
  stmt.run(commitId, file.filePath, file.status, file.additions, file.deletions);
}

export function getCommitFiles(commitId: number): any[] {
  const database = getDatabase();
  return database.prepare('SELECT * FROM commit_files WHERE commit_id = ? ORDER BY file_path').all(commitId);
}

// Identity operations
export function addIdentity(name: string, email: string): void {
  const database = getDatabase();
  database.prepare('INSERT OR IGNORE INTO identities (name, email) VALUES (?, ?)').run(name, email);
}

export function removeIdentity(id: number): void {
  const database = getDatabase();
  database.prepare('DELETE FROM identities WHERE id = ?').run(id);
}

export function listIdentities(): any[] {
  const database = getDatabase();
  return database.prepare('SELECT * FROM identities WHERE is_active = 1 ORDER BY name').all();
}

export function isMe(authorName: string, authorEmail: string): boolean {
  const database = getDatabase();
  const result = database.prepare(
    'SELECT 1 FROM identities WHERE LOWER(TRIM(email)) = LOWER(TRIM(?)) AND is_active = 1'
  ).get(authorEmail);
  return !!result;
}

// Snippet operations
export interface SnippetRow {
  id: string;
  title: string;
  content: string;
  category: string;
  pinned: number;
  copy_count: number;
  created_at: string;
  updated_at: string;
  last_used_at: string;
}

export function getSnippets(): SnippetRow[] {
  const database = getDatabase();
  return database.prepare(
    'SELECT * FROM snippets ORDER BY pinned DESC, last_used_at DESC'
  ).all() as SnippetRow[];
}

export function addSnippet(id: string, title: string, content: string, category: string): void {
  const database = getDatabase();
  const now = new Date().toISOString();
  database.prepare(
    'INSERT INTO snippets (id, title, content, category, created_at, updated_at, last_used_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
  ).run(id, title || null, content, category || '文本', now, now, now);
}

export function updateSnippet(id: string, title: string, content: string, category: string): void {
  const database = getDatabase();
  database.prepare(
    'UPDATE snippets SET title = ?, content = ?, category = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?'
  ).run(title || null, content, category || '文本', id);
}

export function deleteSnippet(id: string): void {
  const database = getDatabase();
  database.prepare('DELETE FROM snippets WHERE id = ?').run(id);
}

export function batchDeleteSnippets(ids: string[]): void {
  if (!ids.length) return;
  const database = getDatabase();
  const placeholders = ids.map(() => '?').join(',');
  const stmt = database.prepare(`DELETE FROM snippets WHERE id IN (${placeholders})`);
  database.transaction(() => {
    stmt.run(...ids);
  })();
}

export function togglePinSnippet(id: string): void {
  const database = getDatabase();
  database.prepare(
    `UPDATE snippets SET pinned = CASE WHEN pinned = 1 THEN 0 ELSE 1 END, updated_at = CURRENT_TIMESTAMP WHERE id = ?`
  ).run(id);
}

export function incrementCopyCount(id: string): void {
  const database = getDatabase();
  database.prepare(
    'UPDATE snippets SET copy_count = copy_count + 1, last_used_at = CURRENT_TIMESTAMP WHERE id = ?'
  ).run(id);
}

// Generic query/execute for IPC
export function query(sql: string, params: any[] = []): any {
  const database = getDatabase();
  return database.prepare(sql).all(...params);
}

export function execute(sql: string, params: any[] = []): any {
  const database = getDatabase();
  return database.prepare(sql).run(...params);
}
