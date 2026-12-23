// init / sync / status: scan -> extract -> เขียน DB -> resolve
import fs from 'node:fs';
import crypto from 'node:crypto';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { openDb, busyTimeoutMs, tx, deleteFileData, nameTokens, setMeta, getMeta } from './db.mjs';
import { scanFiles } from './scan.mjs';
import { extractJs, extractHtml } from './extract-js.mjs';
import { extractPyBatch } from './extract-py.mjs';
import { resolveAll } from './resolve.mjs';
import { isTestPath, VERSION, die } from './util.mjs';

const sha1 = (buf) => crypto.createHash('sha1').update(buf).digest('hex');

function insertExtracted(db, fileId, filePath, R) {
  const insSym = db.prepare('INSERT INTO symbols(file_id,name,qname,kind,line,end_line,exported,parent_id,extends_name) VALUES(?,?,?,?,?,?,?,?,?)');
  const insFts = db.prepare('INSERT INTO symbols_fts(rowid,name_tokens,qname,path) VALUES(?,?,?,?)');
  const ids = [];
  for (const s of R.symbols) {
    const parent = s.parentIdx != null ? ids[s.parentIdx] ?? null : null;
    const r = insSym.run(fileId, s.name, s.qname, s.kind, s.line, s.endLine, s.exported, parent, s.extendsName ?? null);
    const id = Number(r.lastInsertRowid);
    ids.push(id);
    insFts.run(id, nameTokens(s.name) + ' ' + nameTokens(s.qname), s.qname, filePath.replace(/[\/._\-]+/g, ' '));
  }
  const insImp = db.prepare('INSERT INTO imports(file_id,spec,local_name,imported_name,kind,line) VALUES(?,?,?,?,?,?)');
  for (const i of R.imports) insImp.run(fileId, i.spec, i.local ?? null, i.imported ?? null, i.kind, i.line);
  const insExp = db.prepare('INSERT INTO exports(file_id,exported_name,local_name) VALUES(?,?,?)');
  for (const e of R.exports) insExp.run(fileId, e.exported, e.local);
  const insCall = db.prepare('INSERT INTO calls(file_id,caller_id,name,qualifier,line,is_local) VALUES(?,?,?,?,?,?)');
  for (const c of R.calls) insCall.run(fileId, c.callerIdx != null ? ids[c.callerIdx] ?? null : null, c.name, c.qualifier ?? null, c.line, c.local ? 1 : 0);
}

/** รอบ sync: คืนสรุป {added, changed, removed, unchanged, ...}; full=true = ทำใหม่ทั้งหมด */
export function syncProject(db, root, { full = false, log = () => {} } = {}) {
  const t0 = Date.now();
  const { files: scanned, skipped } = scanFiles(root);
  const existing = new Map(db.prepare('SELECT * FROM files').all().map((f) => [f.path, f]));
  const seen = new Set(scanned.map((f) => f.rel));
  const stat = { added: 0, changed: 0, removed: 0, unchanged: 0, touched: 0, parseErrors: 0, skipped, pyWarning: null };

  const toIndex = []; // {f, buf, hash, existingRow}
  const touch = [];
  for (const f of scanned) {
    const ex = existing.get(f.rel);
    if (!full && ex && ex.size === f.size && ex.mtime_ms === f.mtimeMs) { stat.unchanged++; continue; }
    const buf = fs.readFileSync(f.abs);
    const hash = sha1(buf);
    if (!full && ex && ex.hash === hash) { touch.push({ id: ex.id, mtime: f.mtimeMs, size: f.size }); stat.unchanged++; stat.touched++; continue; }
    toIndex.push({ f, buf, hash, ex });
  }
  const removed = [...existing.values()].filter((e) => !seen.has(e.path));

  // Python batch (นอก transaction)
  const pyItems = toIndex.filter((x) => x.f.lang === 'py').map((x) => ({ rel: x.f.rel, abs: x.f.abs }));
  let pyResults = {};
  if (pyItems.length) {
    try { pyResults = extractPyBatch(pyItems); } catch (e) { stat.pyWarning = e.message; }
  }

  const empty = { symbols: [], imports: [], exports: [], calls: [], parseErrors: 0 };
  tx(db, () => {
    for (const r of removed) { deleteFileData(db, r.id); db.prepare('DELETE FROM files WHERE id=?').run(r.id); stat.removed++; }
    for (const t of touch) db.prepare('UPDATE files SET mtime_ms=?, size=? WHERE id=?').run(t.mtime, t.size, t.id);
    for (const { f, buf, hash, ex } of toIndex) {
      let R; let error = null;
      try {
        const text = buf.toString('utf8');
        if (f.lang === 'js') R = extractJs(text, { fileName: f.rel });
        else if (f.lang === 'html') R = extractHtml(text);
        else { R = pyResults[f.rel]; if (!R) { R = empty; error = stat.pyWarning ?? 'ไม่มีผลจาก Python extractor'; } else if (R.error) error = R.error; }
      } catch (e) { R = empty; error = String(e.message ?? e); }
      stat.parseErrors += (R.parseErrors ?? 0);
      let fileId;
      if (ex) {
        deleteFileData(db, ex.id); fileId = ex.id;
        db.prepare('UPDATE files SET lang=?,hash=?,mtime_ms=?,size=?,parse_errors=?,is_test=?,error=? WHERE id=?')
          .run(f.lang, hash, f.mtimeMs, f.size, R.parseErrors ?? 0, isTestPath(f.rel) ? 1 : 0, error, fileId);
        stat.changed++;
      } else {
        const r = db.prepare('INSERT INTO files(path,lang,hash,mtime_ms,size,parse_errors,is_test,error) VALUES(?,?,?,?,?,?,?,?)')
          .run(f.rel, f.lang, hash, f.mtimeMs, f.size, R.parseErrors ?? 0, isTestPath(f.rel) ? 1 : 0, error);
        fileId = Number(r.lastInsertRowid); stat.added++;
      }
      insertExtracted(db, fileId, f.rel, R);
    }
    const dirty = stat.added + stat.changed + stat.removed > 0;
    if (dirty || full || getMeta(db, 'last_resolve') == null) { stat.resolve = resolveAll(db, root); setMeta(db, 'last_resolve', new Date().toISOString()); }
    setMeta(db, 'root', root);
    setMeta(db, 'tool_version', VERSION);
    setMeta(db, 'last_sync', new Date().toISOString());
  });
  stat.ms = Date.now() - t0;
  return stat;
}

/** init = ล้างข้อมูลเดิม + index ทั้งหมด */
export function assertReplaceableDb(dbFile) {
  if (!fs.existsSync(dbFile)) return;
  const st = fs.statSync(dbFile);
  if (!st.isFile()) die(`ปลายทาง --db ไม่ใช่ไฟล์: ${dbFile} — ไม่แตะต้อง`, 2);
  if (st.size === 0) return; // ไฟล์เปล่า ไม่มีข้อมูลให้เสีย
  let ok = false;
  let probe = null;
  try {
    probe = new DatabaseSync(dbFile, { readOnly: true });
    probe.exec(`PRAGMA busy_timeout=${busyTimeoutMs()}`);
    const tbl = new Set(probe.prepare("SELECT name FROM sqlite_master WHERE type='table'").all().map((r) => r.name));
    ok = ['meta', 'files', 'symbols', 'edges'].every((t) => tbl.has(t))
      && !!probe.prepare("SELECT value FROM meta WHERE key='schema_version'").get();
  } catch { ok = false; } finally { try { probe?.close(); } catch { /* ignore */ } }
  if (!ok) die(`ไฟล์ ${dbFile} มีอยู่แล้วและไม่ใช่ฐานข้อมูล LungGraph — ไม่ลบ/ไม่เขียนทับ (เลือก path --db อื่น หรือย้ายไฟล์นั้นออกก่อน)`, 2);
}

export function initProject(dbFile, root, opts = {}) {
  assertReplaceableDb(dbFile);
  if (fs.existsSync(dbFile)) { for (const s of ['', '-wal', '-shm']) try { fs.rmSync(dbFile + s, { force: true }); } catch { /* ignore */ } }
  const db = openDb(dbFile, { create: true });
  const stat = syncProject(db, root, { full: true, ...opts });
  return { db, stat };
}

/** ตรวจ stale โดยไม่แก้ DB: เทียบ mtime/size กับไฟล์จริง */
export function checkStale(db, root) {
  const { files } = scanFiles(root);
  const ex = new Map(db.prepare('SELECT path,size,mtime_ms FROM files').all().map((f) => [f.path, f]));
  let added = 0; let changed = 0; const seen = new Set();
  for (const f of files) {
    seen.add(f.rel);
    const e = ex.get(f.rel);
    if (!e) added++; else if (e.size !== f.size || e.mtime_ms !== f.mtimeMs) changed++;
  }
  let removed = 0; for (const p of ex.keys()) if (!seen.has(p)) removed++;
  return { added, changed, removed, stale: added + changed + removed > 0 };
}

export function projectRoot(db) {
  return getMeta(db, 'root') ?? path.resolve('.');
}
