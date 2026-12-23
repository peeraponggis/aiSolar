// หลายโปรเจกต์สำหรับ MCP: บัญชีรายชื่อโปรเจกต์ (machine-local) + resolve ชื่อ/path -> { name, root, db }
// เก็บ registry ใน <lunggraph>/.cache/projects.json (gitignored) · index ของโปรเจกต์ใหม่เก็บใน .cache/<slug>-<hash8>.db
// (ไม่เขียนโฟลเดอร์ .lunggraph ลงโปรเจกต์อื่นโดยไม่จำเป็น)
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { die } from './util.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));

export const LUNGGRAPH_HOME = process.env.LUNGGRAPH_HOME ? path.resolve(process.env.LUNGGRAPH_HOME) : path.resolve(HERE, '..');

export function registryPath() {
  return process.env.LUNGGRAPH_REGISTRY ? path.resolve(process.env.LUNGGRAPH_REGISTRY) : path.join(LUNGGRAPH_HOME, '.cache', 'projects.json');
}

export function cacheDir() {
  return process.env.LUNGGRAPH_CACHE_DIR ? path.resolve(process.env.LUNGGRAPH_CACHE_DIR) : path.join(LUNGGRAPH_HOME, '.cache');
}

export const normKey = (s) => String(s).trim().toLowerCase();
export const normRoot = (p) => path.resolve(p);

function hashRoot(root) {
  // windows: ตัวพิมพ์เล็ก/ใหญ่ไม่ทำให้ได้ DB คนละไฟล์
  const key = process.platform === 'win32' ? normRoot(root).toLowerCase() : normRoot(root);
  return crypto.createHash('sha1').update(key).digest('hex').slice(0, 8);
}

export function slugify(name) {
  const s = String(name).trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40);
  return s || 'project';
}

/** path ของ DB กลางสำหรับโปรเจกต์ตาม root (คงที่ต่อ root — เปลี่ยนชื่อที่ลงทะเบียนแล้ว DB เดิมยังใช้ได้) */
export function cacheDbPath(root) {
  const base = path.basename(normRoot(root)) || 'project';
  return path.join(cacheDir(), `${slugify(base)}-${hashRoot(root)}.db`);
}

export function loadRegistry() {
  try {
    const raw = JSON.parse(fs.readFileSync(registryPath(), 'utf8'));
    const projects = raw && typeof raw === 'object' && raw.projects && typeof raw.projects === 'object' ? raw.projects : {};
    return { version: 1, projects: { ...projects } };
  } catch {
    return { version: 1, projects: {} };
  }
}

export function saveRegistry(reg) {
  const file = registryPath();
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = file + `.tmp-${process.pid}`;
  fs.writeFileSync(tmp, JSON.stringify(reg, null, 2) + '\n');
  fs.renameSync(tmp, file);
}

/** อ่าน root จาก meta ของ DB (ไม่เช็ก schema/ไม่แก้ DB) — คืน null ถ้าไม่มี/อ่านไม่ได้ */
export function peekRoot(dbFile) {
  if (!dbFile || !fs.existsSync(dbFile)) return null;
  let db = null;
  try {
    db = new DatabaseSync(dbFile, { readOnly: true });
    const r = db.prepare("SELECT value FROM meta WHERE key='root'").get();
    return r?.value ?? null;
  } catch {
    return null;
  } finally {
    try { db?.close(); } catch { /* ปิดไปแล้ว */ }
  }
}

/** หา entry ใน registry ตามชื่อ (ไม่สนตัวพิมพ์เล็ก/ใหญ่) */
export function findByName(reg, name) {
  const k = normKey(name);
  for (const [key, v] of Object.entries(reg.projects)) {
    if (normKey(key) === k) return { key, ...v };
  }
  return null;
}

/** หา entry ใน registry ตาม root (path เดียวกัน) */
export function findByRoot(reg, root) {
  const want = process.platform === 'win32' ? normRoot(root).toLowerCase() : normRoot(root);
  for (const [key, v] of Object.entries(reg.projects)) {
    if (!v?.root) continue;
    const r = process.platform === 'win32' ? normRoot(v.root).toLowerCase() : normRoot(v.root);
    if (r === want) return { key, ...v };
  }
  return null;
}

/** เพิ่ม/อัปเดตโปรเจกต์ใน registry — คืนชื่อ key ที่ใช้เรียกได้ */
export function registerProject({ name, root, db }) {
  const reg = loadRegistry();
  const r = normRoot(root);
  let key = String(name ?? '').trim() || path.basename(r) || 'project';
  // มี entry ของ root นี้อยู่แล้ว → อัปเดต entry เดิม (ไม่สร้างซ้ำ)
  const byRoot = findByRoot(reg, r);
  if (byRoot) {
    if (name && normKey(name) !== normKey(byRoot.key)) {
      // ผู้ใช้ระบุชื่อใหม่: ถ้าชื่อใหม่ชนกับโปรเจกต์อื่นให้ใช้ชื่อเดิมของ root นี้
      const conflict = findByName(reg, name);
      if (!conflict || normKey(conflict.key) === normKey(byRoot.key)) {
        delete reg.projects[byRoot.key];
        key = String(name).trim();
      } else {
        key = byRoot.key;
      }
    } else {
      key = byRoot.key;
    }
    reg.projects[key] = { root: r, db: normRoot(db), updated: new Date().toISOString() };
    saveRegistry(reg);
    return key;
  }
  // ชื่อชนกับโปรเจกต์อื่น (root ต่างกัน): ถ้าเป็นชื่อที่ผู้ใช้ระบุเอง → แจ้งเตือน, ถ้า derive จาก basename → เติม -2, -3
  const conflict = findByName(reg, key);
  if (conflict) {
    if (name) die(`ชื่อโปรเจกต์ "${key}" ถูกใช้กับ root อื่นแล้ว (${conflict.root}) — เลือกชื่ออื่น หรือใช้ path แทน`);
    let i = 2;
    while (findByName(reg, `${key}-${i}`)) i++;
    key = `${key}-${i}`;
  }
  reg.projects[key] = { root: r, db: normRoot(db), updated: new Date().toISOString() };
  saveRegistry(reg);
  return key;
}

/**
 * resolve ค่า project (ชื่อใน registry หรือ path โฟลเดอร์) → { name, root, db, source }
 * - ชื่อตรงกับ default project (จาก LUNGGRAPH_DB) หรือ path ตรงกับ default root → ใช้ DB เริ่มต้น
 * - path โฟลเดอร์ใหม่ → DB กลาง cacheDbPath(root)
 * ไม่ระบุ project → คืน default ตามเดิม
 */
export function resolveProjectTarget(project, { defaultDb, defaultRoot = null, registry = null } = {}) {
  const raw = String(project ?? '').trim();
  if (!raw) return { name: null, root: defaultRoot, db: defaultDb, source: 'default', provided: false };
  const reg = registry ?? loadRegistry();
  const defRoot = defaultRoot ?? peekRoot(defaultDb);
  const defName = defRoot ? path.basename(defRoot) : null;

  // 1) ชื่อใน registry
  const byName = findByName(reg, raw);
  if (byName) return { name: byName.key, root: normRoot(byName.root), db: normRoot(byName.db), source: 'registry', provided: true };

  // 2) ตรงกับ default project (ชื่อหรือ path)
  if (raw.toLowerCase() === 'default' || (defName && normKey(raw) === normKey(defName))) {
    return { name: defName ?? raw, root: defRoot, db: normRoot(defaultDb), source: 'default-project', provided: true };
  }
  const resolved = path.resolve(raw);
  if (defRoot && ((process.platform === 'win32' ? resolved.toLowerCase() === normRoot(defRoot).toLowerCase() : resolved === normRoot(defRoot)))) {
    return { name: defName ?? path.basename(resolved), root: normRoot(defRoot), db: normRoot(defaultDb), source: 'default-project', provided: true };
  }

  // 3) path โฟลเดอร์
  if (fs.existsSync(resolved)) {
    if (!fs.statSync(resolved).isDirectory()) die(`project ต้องเป็นชื่อโปรเจกต์หรือโฟลเดอร์โปรเจกต์ (ไม่ใช่ไฟล์): ${resolved}`);
    const root = normRoot(resolved);
    const byRoot = findByRoot(reg, root);
    if (byRoot) return { name: byRoot.key, root: normRoot(byRoot.root), db: normRoot(byRoot.db), source: 'registry-root', provided: true };
    const name = path.basename(root) || 'project';
    return { name, root, db: normRoot(cacheDbPath(root)), source: 'path', provided: true };
  }

  const known = Object.keys(reg.projects).map((k) => `${k} (${reg.projects[k].root})`);
  die(`ไม่รู้จักโปรเจกต์ "${raw}" — ระบุ absolute path ของโฟลเดอร์โปรเจกต์ หรือชื่อที่ลงทะเบียนไว้${known.length ? `: ${known.join(' · ')}` : ' (ยังไม่มีโปรเจกต์อื่นลงทะเบียน — ใช้ lunggraph_init หรือส่ง project เป็น path)'}`);
}

/** ข้อมูลโปรเจกต์เริ่มต้น (สำหรับ lunggraph_projects) */
export function defaultProjectInfo(defaultDb, defaultRoot = null) {
  const root = defaultRoot ?? peekRoot(defaultDb);
  return { name: root ? path.basename(root) : 'default', root, db: defaultDb };
}

/** ข้อความรายการโปรเจกต์ (ใช้ทั้ง MCP lunggraph_projects และ CLI projects) */
export function formatProjects({ defaultDb, defaultRoot = null }) {
  const def = defaultProjectInfo(defaultDb, defaultRoot);
  const reg = loadRegistry();
  const mark = (p) => (fs.existsSync(p) ? 'มี index' : 'ยังไม่มี index (จะสร้างอัตโนมัติเมื่อเรียกใช้)');
  const lines = [
    `โปรเจกต์เริ่มต้น: ${def.name}`,
    `  root: ${def.root ?? '(ไม่ทราบ root — ยังไม่มี index)'}`,
    `  db:   ${def.db}  (${mark(def.db)})`,
  ];
  const entries = Object.entries(reg.projects).filter(([key]) => normKey(key) !== normKey(def.name));
  if (entries.length) {
    lines.push(`ลงทะเบียนไว้ ${entries.length} โปรเจกต์:`);
    for (const [key, v] of entries) lines.push(`  ${key}  root: ${v.root}  db: ${v.db}  (${mark(v.db)})`);
  } else {
    lines.push('ยังไม่มีโปรเจกต์อื่นลงทะเบียน');
  }
  lines.push('วิธีใช้โปรเจกต์อื่น: ใส่พารามิเตอร์ project = ชื่อที่ลงทะเบียน หรือ absolute path ของโฟลเดอร์โปรเจกต์ ใน tool อื่นได้เลย — ครั้งแรกจะสร้าง index และลงทะเบียนให้อัตโนมัติ (หรือเรียก lunggraph_init ก่อน)');
  return lines.join('\n');
}
