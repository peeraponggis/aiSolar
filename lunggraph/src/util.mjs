// ฟังก์ชันช่วยทั่วไป: path, glob, ตรวจไฟล์ test
import path from 'node:path';

export const VERSION = '1.3.0';
export const SCHEMA_VERSION = 3;

export const JS_EXTS = new Set(['.js', '.mjs', '.cjs', '.jsx', '.ts', '.tsx', '.mts', '.cts']);
export const PY_EXTS = new Set(['.py']);
export const HTML_EXTS = new Set(['.html', '.htm']);
export const SQL_EXTS = new Set(['.sql']);
// ไฟล์ config ที่ resolver อ่าน (package.json exports/imports/workspaces, tsconfig paths) — เก็บเป็น lang 'cfg' ไม่มี symbol
// เพื่อให้การแก้ไฟล์เหล่านี้ทำให้ sync สั่ง resolve ใหม่ (เดิมแก้ tsconfig แล้วไม่ resolve ใหม่)
const CFG_NAME = /^(package|tsconfig(\.[\w-]+)?|jsconfig)\.json$/i;

export function toPosix(p) {
  return p.split(path.sep).join('/');
}

export function langOf(file) {
  if (CFG_NAME.test(path.basename(file))) return 'cfg';
  const ext = path.extname(file).toLowerCase();
  if (SQL_EXTS.has(ext)) return 'sql';
  if (JS_EXTS.has(ext)) return 'js';
  if (PY_EXTS.has(ext)) return 'py';
  if (HTML_EXTS.has(ext)) return 'html';
  return null;
}

/** แปลง glob (รองรับ ** * ?) เป็น RegExp */
export function globToRegExp(glob) {
  let re = '';
  const g = glob.replace(/\\/g, '/');
  for (let i = 0; i < g.length; i++) {
    const c = g[i];
    if (c === '*') {
      if (g[i + 1] === '*') {
        i++;
        if (g[i + 1] === '/') { i++; re += '(?:.*/)?'; } else re += '.*';
      } else re += '[^/]*';
    } else if (c === '?') re += '[^/]';
    else if ('.+^${}()|[]\\'.includes(c)) re += '\\' + c;
    else re += c;
  }
  return new RegExp('^' + re + '$');
}

/** ตรวจว่า path (posix, สัมพัทธ์ root) ตรงกับ glob — ถ้า glob ไม่มี / จะเทียบ basename ด้วย */
export function matchGlob(glob, rel) {
  const re = globToRegExp(glob);
  if (re.test(rel)) return true;
  if (!glob.includes('/')) return re.test(rel.split('/').pop());
  return false;
}

const TEST_PATTERNS = [
  /(^|\/)(test|tests|__tests__|spec|specs)\//i,
  /\.(test|spec)\.[^/]+$/i,
  /(^|\/)test_[^/]+\.py$/i,
  /_test\.py$/i,
];
export function isTestPath(rel) {
  return TEST_PATTERNS.some((r) => r.test(rel));
}

export function die(msg, code = 2) {
  const e = new Error(msg);
  e.exitCode = code;
  e.userMessage = true;
  throw e;
}
