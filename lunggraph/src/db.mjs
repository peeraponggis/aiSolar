// SQLite (node:sqlite) — schema, เปิด/สร้างฐานข้อมูล
import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import { SCHEMA_VERSION, die } from './util.mjs';

const SCHEMA = `
CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT);
CREATE TABLE IF NOT EXISTS files (
  id INTEGER PRIMARY KEY, path TEXT UNIQUE NOT NULL, lang TEXT NOT NULL, hash TEXT, mtime_ms REAL, size INTEGER,
  parse_errors INTEGER DEFAULT 0, is_test INTEGER DEFAULT 0, error TEXT);
CREATE TABLE IF NOT EXISTS symbols (
  id INTEGER PRIMARY KEY, file_id INTEGER NOT NULL, name TEXT NOT NULL, qname TEXT NOT NULL, kind TEXT NOT NULL,
  line INTEGER, end_line INTEGER, exported INTEGER DEFAULT 0, parent_id INTEGER, extends_name TEXT, ret_type TEXT);
CREATE TABLE IF NOT EXISTS imports (
  id INTEGER PRIMARY KEY, file_id INTEGER NOT NULL, spec TEXT, local_name TEXT, imported_name TEXT, kind TEXT, line INTEGER,
  resolved_file_id INTEGER);
CREATE TABLE IF NOT EXISTS exports (id INTEGER PRIMARY KEY, file_id INTEGER NOT NULL, exported_name TEXT, local_name TEXT);
CREATE TABLE IF NOT EXISTS calls (
  id INTEGER PRIMARY KEY, file_id INTEGER NOT NULL, caller_id INTEGER, name TEXT, qualifier TEXT, line INTEGER, is_local INTEGER DEFAULT 0,
  recv_type TEXT, recv_src TEXT);                         -- ชนิดของ receiver จาก JSDoc/TS/Python annotation/new (ถ้ามี)
CREATE TABLE IF NOT EXISTS type_aliases (id INTEGER PRIMARY KEY, file_id INTEGER NOT NULL, name TEXT NOT NULL, target TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS refs (                          -- SQL: อ้างถึง table/view/function (FK, view FROM/JOIN, index ON, policy ON ...)
  id INTEGER PRIMARY KEY, file_id INTEGER NOT NULL, src_symbol_id INTEGER, name TEXT NOT NULL, line INTEGER, rkind TEXT NOT NULL, strong INTEGER DEFAULT 1);
CREATE TABLE IF NOT EXISTS edges (
  id INTEGER PRIMARY KEY, kind TEXT NOT NULL,            -- 'import' | 'call' | 'ref'
  src_file_id INTEGER NOT NULL, src_symbol_id INTEGER,   -- NULL = ระดับ module
  dst_file_id INTEGER, dst_symbol_id INTEGER,
  name TEXT, line INTEGER, confidence REAL, resolved INTEGER NOT NULL, reason TEXT);
CREATE INDEX IF NOT EXISTS ix_sym_file ON symbols(file_id);
CREATE INDEX IF NOT EXISTS ix_sym_name ON symbols(name);
CREATE INDEX IF NOT EXISTS ix_imp_file ON imports(file_id);
CREATE INDEX IF NOT EXISTS ix_exp_file ON exports(file_id);
CREATE INDEX IF NOT EXISTS ix_call_file ON calls(file_id);
CREATE INDEX IF NOT EXISTS ix_alias_file ON type_aliases(file_id);
CREATE INDEX IF NOT EXISTS ix_refs_file ON refs(file_id);
CREATE INDEX IF NOT EXISTS ix_edge_src ON edges(src_symbol_id);
CREATE INDEX IF NOT EXISTS ix_edge_dst ON edges(dst_symbol_id);
CREATE INDEX IF NOT EXISTS ix_edge_sf ON edges(src_file_id, kind);
CREATE INDEX IF NOT EXISTS ix_edge_df ON edges(dst_file_id, kind);
CREATE VIRTUAL TABLE IF NOT EXISTS symbols_fts USING fts5(name_tokens, qname, path, tokenize='unicode61');
`;

/** รอ lock จากโปรเซสอื่นกี่ ms ก่อนยอมแพ้ (override ด้วย env LUNGGRAPH_BUSY_TIMEOUT_MS; ใช้ใน test) */
export function busyTimeoutMs() {
  const v = Number(process.env.LUNGGRAPH_BUSY_TIMEOUT_MS);
  return Number.isFinite(v) && v >= 0 ? Math.floor(v) : 5000;
}

/** error จาก SQLite ที่เกิดจากฐานข้อมูลถูกล็อกโดยโปรเซสอื่น (SQLITE_BUSY / SQLITE_LOCKED) */
export function isLockError(e) {
  return /database is locked|SQLITE_BUSY|SQLITE_LOCKED|database table is locked/i.test(String(e?.message ?? e)) || e?.errcode === 5 || e?.errcode === 6;
}

export function defaultDbPath(root) {
  return path.join(root, '.lunggraph', 'lunggraph.db');
}

export function resolveDbPath({ db, root }) {
  if (db) return path.resolve(db);
  if (process.env.LUNGGRAPH_DB) return path.resolve(process.env.LUNGGRAPH_DB);
  // ลำดับ: --db > LUNGGRAPH_DB > (--root | LUNGGRAPH_ROOT | cwd)/.lunggraph/lunggraph.db
  return defaultDbPath(path.resolve(root ?? process.env.LUNGGRAPH_ROOT ?? process.cwd()));
}

export function openDb(file, { create = false } = {}) {
  if (!create && !fs.existsSync(file)) {
    die(`ยังไม่ได้สร้าง index — ไม่พบฐานข้อมูลที่ ${file}\nรัน \`lunggraph init [โฟลเดอร์โปรเจกต์]\` ก่อน (หรือระบุ --db <path>)`, 2);
  }
  if (create) fs.mkdirSync(path.dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  try {
    db.exec(`PRAGMA busy_timeout=${busyTimeoutMs()}; PRAGMA journal_mode=WAL; PRAGMA synchronous=NORMAL;`);
    if (create) {
      db.exec(SCHEMA);
      setMeta(db, 'schema_version', String(SCHEMA_VERSION));
    } else {
      const v = getMeta(db, 'schema_version');
      if (v !== String(SCHEMA_VERSION)) {
        die(`เวอร์ชัน schema ของ index (${v ?? 'ไม่มี'}) ไม่ตรงกับโปรแกรม (${SCHEMA_VERSION}) — รัน \`lunggraph init\` ใหม่`, 2);
      }
    }
  } catch (e) { closeDb(db); throw e; } // ไม่ปล่อย handle รั่วเมื่อ error (เช่นชนล็อกหรือ schema ไม่ตรง)
  return db;
}

/** ปิด DB โดยไม่ throw (ปิดซ้ำ/ไม่ได้เปิดก็ไม่เป็นไร) */
export function closeDb(db) {
  try { db?.close(); } catch { /* ปิดไปแล้ว */ }
}

export function getMeta(db, key) {
  const r = db.prepare('SELECT value FROM meta WHERE key=?').get(key);
  return r ? r.value : null;
}
export function setMeta(db, key, value) {
  db.prepare('INSERT INTO meta(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value').run(key, String(value));
}

export function tx(db, fn) {
  db.exec('BEGIN IMMEDIATE'); // IMMEDIATE: ให้ busy_timeout รอ write lock จริง (BEGIN deferred ไม่เรียก busy handler ตอนยกระดับ read→write)
  try { const r = fn(); db.exec('COMMIT'); return r; } catch (e) { db.exec('ROLLBACK'); throw e; }
}

/** ลบข้อมูลทุกอย่างของไฟล์ (ก่อน re-index หรือเมื่อไฟล์ถูกลบ) */
export function deleteFileData(db, fileId) {
  db.prepare('DELETE FROM symbols_fts WHERE rowid IN (SELECT id FROM symbols WHERE file_id=?)').run(fileId);
  for (const t of ['symbols', 'imports', 'exports', 'calls', 'type_aliases', 'refs']) db.prepare(`DELETE FROM ${t} WHERE file_id=?`).run(fileId);
}

/** แยกชื่อ camelCase/snake_case เป็นคำ เพื่อให้ FTS ค้นเจอ */
export function nameTokens(name) {
  return name.replace(/([a-z0-9])([A-Z])/g, '$1 $2').replace(/[_\-.$]+/g, ' ').toLowerCase() + ' ' + name.toLowerCase();
}
