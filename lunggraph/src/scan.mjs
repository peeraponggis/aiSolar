// สแกนไฟล์ในโปรเจกต์ (เคารพ .gitignore แบบง่าย + .lunggraphignore) — ไม่อ่านเนื้อไฟล์
import fs from 'node:fs';
import path from 'node:path';
import { langOf, toPosix, globToRegExp } from './util.mjs';

const SKIP_DIRS = new Set([
  'node_modules', '.git', '.lunggraph', '.cache', 'dist', 'build', 'coverage', '.next', '.nuxt',
  '__pycache__', '.venv', 'venv', '.tox', '.mypy_cache', '.pytest_cache', '.vite', '.turbo', '.svn', '.hg',
]);
// ไฟล์เสี่ยง secrets — ไม่เก็บแน่นอน แม้นามสกุลจะตรง
// ชื่อไฟล์ที่ขึ้นต้น/มีคำว่า secret(s)/credential(s) คั่นด้วย . _ - (เช่น secret_config.js, my-credentials.js) — ไม่ตัด secretary.js
const SECRET_NAME = /(^\.env|\.pem$|\.key$|\.pfx$|\.p12$|id_rsa|(^|[._-])(secrets?|credentials?)([._-]|$))/i;
export const MAX_FILE_BYTES = 1024 * 1024;

// คอมไพล์ glob เป็น RegExp ครั้งเดียวต่อรอบสแกน (เดิมสร้าง RegExp ใหม่ทุกคู่ pattern×path — ช้ามากเมื่อ .gitignore ยาวและไฟล์เยอะ)
// semantics เหมือน matchGlob: ตรงทั้ง path หรือ (ถ้า glob ไม่มี '/') ตรง basename ; รวมกรณีลูกหลานของโฟลเดอร์ที่ถูก ignore (glob/**)
function compile(glob) {
  const re = globToRegExp(glob); const reDeep = globToRegExp(glob + '/**'); const bare = !glob.includes('/');
  return (rel, base) => re.test(rel) || (bare && re.test(base)) || reDeep.test(rel) || (bare && reDeep.test(base));
}

function loadIgnore(root) {
  const pats = [];
  for (const f of ['.gitignore', '.lunggraphignore']) {
    try {
      for (let line of fs.readFileSync(path.join(root, f), 'utf8').split(/\r?\n/)) {
        line = line.trim();
        if (!line || line.startsWith('#') || line.startsWith('!')) continue;
        line = line.replace(/^\//, '').replace(/\/$/, '');
        pats.push(compile(line));
      }
    } catch { /* ไม่มีไฟล์ */ }
  }
  return pats;
}

/** คืน [{rel, abs, lang, size, mtimeMs}] */
export function scanFiles(root) {
  const ignore = loadIgnore(root);
  const out = [];
  const skipped = { tooBig: 0, secret: 0 };
  const isIgnored = (rel) => { const base = rel.slice(rel.lastIndexOf('/') + 1); return ignore.some((m) => m(rel, base)); };
  (function walk(dir) {
    let entries;
    try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
    for (const e of entries) {
      const abs = path.join(dir, e.name);
      const rel = toPosix(path.relative(root, abs));
      if (e.isDirectory()) {
        if (SKIP_DIRS.has(e.name) || isIgnored(rel)) continue;
        walk(abs);
      } else if (e.isFile()) {
        const lang = langOf(e.name);
        if (!lang) continue;
        if (SECRET_NAME.test(e.name)) { skipped.secret++; continue; }
        if (isIgnored(rel)) continue;
        const st = fs.statSync(abs);
        if (st.size > MAX_FILE_BYTES) { skipped.tooBig++; continue; }
        out.push({ rel, abs, lang, size: st.size, mtimeMs: st.mtimeMs });
      }
    }
  })(root);
  out.sort((a, b) => (a.rel < b.rel ? -1 : 1));
  return { files: out, skipped };
}
