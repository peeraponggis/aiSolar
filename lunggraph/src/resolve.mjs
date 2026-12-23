// Resolver แบบ heuristic: จับคู่ import -> ไฟล์, call -> symbol พร้อมค่าความมั่นใจ (confidence)
// หลักการ: จับคู่ same-file / imported symbol ก่อน แล้วค่อย unique global name — ถ้าก้ำกึ่งบันทึกเป็น unresolved ห้ามเดา
import path from 'node:path';
import fs from 'node:fs';
import ts from 'typescript';
import { parseTypeText } from './types.mjs';
import { globToRegExp } from './util.mjs';

const JS_TRY = ['.ts', '.tsx', '.js', '.mjs', '.cjs', '.jsx', '.mts', '.cts'];
// ชื่อ method ที่พบทั่วไปใน built-in/library — ห้ามใช้ heuristic "ชื่อ method ไม่ซ้ำ" กับชื่อเหล่านี้
const COMMON_METHODS = new Set(['push', 'pop', 'map', 'filter', 'forEach', 'reduce', 'get', 'set', 'has', 'add', 'delete', 'clear', 'then',
  'catch', 'finally', 'log', 'warn', 'error', 'info', 'join', 'split', 'slice', 'splice', 'includes', 'indexOf', 'find', 'some', 'every',
  'keys', 'values', 'entries', 'toString', 'trim', 'replace', 'match', 'test', 'exec', 'call', 'apply', 'bind', 'on', 'off', 'emit', 'once',
  'send', 'json', 'status', 'end', 'write', 'read', 'close', 'open', 'append', 'remove', 'update', 'insert', 'select', 'from', 'query',
  'run', 'start', 'stop', 'init', 'next', 'append', 'extend', 'items', 'copy', 'format', 'sort', 'concat', 'reverse', 'fill', 'parse',
  'stringify', 'assign', 'freeze', 'resolve', 'reject', 'all', 'race', 'now', 'floor', 'ceil', 'round', 'max', 'min', 'abs', 'random']);

export function loadPathsConfig(root) {
  for (const name of ['tsconfig.json', 'jsconfig.json']) {
    const f = path.join(root, name);
    if (!fs.existsSync(f)) continue;
    try {
      const cfg = ts.readConfigFile(f, ts.sys.readFile);
      const co = cfg.config?.compilerOptions;
      if (!co) continue;
      const baseUrl = co.baseUrl ? path.posix.normalize(co.baseUrl.replace(/\\/g, '/')) : null;
      const paths = Object.entries(co.paths ?? {}).map(([k, targets]) => ({
        re: new RegExp('^' + k.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace('*', '(.*)') + '$'), targets,
      }));
      return { baseUrl: baseUrl === '.' ? '' : baseUrl, paths };
    } catch { /* ข้าม */ }
  }
  return { baseUrl: null, paths: [] };
}

// เงื่อนไข (conditions) ของ package.json exports/imports ที่ยอมรับ — ไม่รวม "types" (ชี้ไป .d.ts ซึ่งไม่ได้ index)
const EXPORT_CONDITIONS = new Set(['import', 'default', 'node', 'module', 'require', 'browser', 'development', 'production']);
const DIST_DIRS = /(^|\/)(dist|build|lib|out)\//;

function pickCondition(v) {
  if (v == null) return null;
  if (typeof v === 'string') return v;
  if (Array.isArray(v)) { for (const x of v) { const r = pickCondition(x); if (r) return r; } return null; }
  if (typeof v === 'object') { for (const k of Object.keys(v)) if (EXPORT_CONDITIONS.has(k)) { const r = pickCondition(v[k]); if (r) return r; } }
  return null;
}
/** ค้นใน exports/imports map: exact ก่อน แล้ว pattern "x/*" ที่ prefix ยาวสุด; คืนข้อความเป้าหมาย (relative) หรือ null */
function lookupMap(map, key) {
  if (map == null) return null;
  const isMap = typeof map === 'object' && !Array.isArray(map) && Object.keys(map).some((k) => k.startsWith('.') || k.startsWith('#'));
  if (!isMap) return key === '.' ? pickCondition(map) : null;
  if (Object.hasOwn(map, key) && !key.includes('*')) return pickCondition(map[key]);
  let best = null;
  for (const k of Object.keys(map)) {
    const i = k.indexOf('*'); if (i < 0) continue;
    const pre = k.slice(0, i); const post = k.slice(i + 1);
    if (key.startsWith(pre) && key.endsWith(post) && key.length >= k.length - 1 && (!best || pre.length > best.pre.length)) best = { k, pre, post };
  }
  if (!best) return null;
  const t = pickCondition(map[best.k]);
  return t ? t.replace(/\*/g, key.slice(best.pre.length, key.length - best.post.length)) : null;
}

/** อ่าน package.json ที่ index ไว้ (lang cfg): exports/imports/main/workspaces — ใช้ resolve spec แบบ bare/#alias/workspace */
function loadPackages(root, files) {
  const pkgs = [];
  for (const f of files) {
    if (f.lang !== 'cfg' || path.posix.basename(f.path) !== 'package.json') continue;
    let j;
    try { j = JSON.parse(fs.readFileSync(path.join(root, f.path), 'utf8')); } catch { continue; }
    if (!j || typeof j !== 'object') continue;
    const d = path.posix.dirname(f.path);
    pkgs.push({ dir: d === '.' ? '' : d, name: typeof j.name === 'string' ? j.name : null, exports: j.exports, imports: j.imports, main: j.main, module: j.module, workspaces: j.workspaces, workspace: false });
  }
  const rootPkg = pkgs.find((p) => p.dir === '');
  const ws = rootPkg?.workspaces;
  const globs = (Array.isArray(ws) ? ws : Array.isArray(ws?.packages) ? ws.packages : []).filter((g) => typeof g === 'string' && !g.startsWith('!'))
    .map((g) => globToRegExp(g.replace(/^\.\//, '').replace(/\/$/, '')));
  for (const p of pkgs) p.workspace = p.dir !== '' && globs.some((re) => re.test(p.dir));
  const byDir = new Map(pkgs.map((p) => [p.dir, p]));
  const workspaceByName = new Map(pkgs.filter((p) => p.workspace && p.name).map((p) => [p.name, p]));
  return { pkgs, byDir, workspaceByName };
}

export function resolveAll(db, root) {
  const cfg = loadPathsConfig(root);
  const files = db.prepare('SELECT id,path,lang FROM files').all();
  const byPath = new Map(files.map((f) => [f.path, f]));
  const fileById = new Map(files.map((f) => [f.id, f]));
  const packages = loadPackages(root, files);

  const tryFile = (p) => {
    p = path.posix.normalize(p);
    if (p.startsWith('..')) return null;
    return byPath.get(p) ?? null;
  };
  function jsCandidates(base) {
    const c = [base];
    for (const e of JS_TRY) c.push(base + e);
    for (const e of JS_TRY) c.push(base + '/index' + e);
    const m = /^(.*)\.(m?js|cjs|jsx)$/.exec(base);
    if (m) { const stem = m[1]; for (const e of ['.ts', '.tsx', '.mts', '.cts']) c.push(stem + e); }
    return c;
  }
  const firstFile = (cands) => { for (const c of cands) { const f = tryFile(c); if (f) return f; } return null; };

  // ---------- package.json: exports / imports (#alias) / workspace / self-reference ----------
  function nearestPkg(filePath) {
    let d = path.posix.dirname(filePath); if (d === '.') d = '';
    for (;;) {
      const p = packages.byDir.get(d); if (p) return p;
      if (!d) return null;
      const i = d.lastIndexOf('/'); d = i < 0 ? '' : d.slice(0, i);
    }
  }
  function pkgTargetFile(pkg, target) {
    if (!target || !target.startsWith('.')) return null; // ชี้ไป package ภายนอก
    const base = path.posix.join(pkg.dir, target);
    const c = jsCandidates(base);
    if (DIST_DIRS.test(base)) c.push(...jsCandidates(base.replace(DIST_DIRS, '$1src/'))); // ผล build ไม่ได้ index → ลองซอร์สที่ตรงกัน
    return firstFile(c);
  }
  function resolvePkgSubpath(pkg, sub) {
    if (pkg.exports != null) return pkgTargetFile(pkg, lookupMap(pkg.exports, sub));
    if (sub === '.') {
      const main = pkg.module ?? pkg.main;
      const f = main ? pkgTargetFile(pkg, './' + String(main).replace(/^\.\//, '')) : null;
      return f ?? firstFile([...jsCandidates(path.posix.join(pkg.dir, 'index')), ...jsCandidates(path.posix.join(pkg.dir, 'src/index'))]);
    }
    return pkgTargetFile(pkg, sub); // import ลึกแบบไม่มี exports map: @a/pkg/src/x
  }
  function resolvePackageSpec(file, spec) {
    if (!packages.pkgs.length) return null;
    if (spec.startsWith('#')) {
      const pkg = nearestPkg(file.path);
      return pkg?.imports ? pkgTargetFile(pkg, lookupMap(pkg.imports, spec)) : null;
    }
    const m = /^(@[^/]+\/[^/]+|[^@/][^/]*)(\/.*)?$/.exec(spec);
    if (!m) return null;
    const self = nearestPkg(file.path);
    const pkg = packages.workspaceByName.get(m[1]) ?? (self?.name === m[1] ? self : null);
    return pkg ? resolvePkgSubpath(pkg, m[2] ? '.' + m[2] : '.') : null;
  }

  function resolveSpec(file, spec, kind) {
    if (!spec) return { file: null, rel: false };
    const dir = path.posix.dirname(file.path);
    if (file.lang === 'py') {
      const m = /^(\.*)(.*)$/.exec(spec);
      const level = m[1].length; const rest = m[2].replace(/\./g, '/');
      const mods = (base) => (rest ? [`${base}/${rest}.py`, `${base}/${rest}/__init__.py`] : [`${base}/__init__.py`]);
      if (level > 0) {
        let base = dir; for (let i = 1; i < level; i++) base = path.posix.dirname(base);
        return { file: firstFile(mods(base === '.' ? '' : base).map((p) => p.replace(/^\//, ''))), rel: true, baseDir: base };
      }
      const bases = ['', dir === '.' ? '' : dir, 'src'];
      for (const b of bases) { const f = firstFile(mods(b).map((p) => p.replace(/^\//, ''))); if (f) return { file: f, rel: false }; }
      return { file: null, rel: false };
    }
    // js / html
    const isRel = spec.startsWith('.');
    if (kind === 'script') {
      const clean = spec.split(/[?#]/)[0];
      if (/^(https?:)?\/\//i.test(clean)) return { file: null, rel: false };
      const base = clean.startsWith('/') ? clean.slice(1) : path.posix.join(dir, clean);
      return { file: firstFile([base]), rel: true };
    }
    if (isRel || spec.startsWith('/')) {
      const base = spec.startsWith('/') ? spec.slice(1) : path.posix.join(dir, spec);
      return { file: firstFile(jsCandidates(base)), rel: true };
    }
    for (const { re, targets } of cfg.paths) {
      const mm = re.exec(spec);
      if (!mm) continue;
      for (const t of targets) {
        const sub = t.replace('*', mm[1] ?? '');
        const f = firstFile(jsCandidates(path.posix.join(cfg.baseUrl ?? '', sub)));
        if (f) return { file: f, rel: false };
      }
    }
    if (cfg.baseUrl !== null) { const f = firstFile(jsCandidates(path.posix.join(cfg.baseUrl, spec))); if (f) return { file: f, rel: false }; }
    const pf = resolvePackageSpec(file, spec);
    if (pf) return { file: pf, rel: false };
    return { file: null, rel: false }; // bare package = external
  }

  // ---------- โหลดข้อมูลดิบ ----------
  const syms = db.prepare('SELECT * FROM symbols').all();
  const symById = new Map(syms.map((s) => [s.id, s]));
  const imports = db.prepare('SELECT * FROM imports').all();
  const exportsRows = db.prepare('SELECT * FROM exports').all();
  const calls = db.prepare('SELECT * FROM calls').all();
  const aliasesByFile = new Map();
  for (const a of db.prepare('SELECT file_id,name,target FROM type_aliases').all()) {
    if (!aliasesByFile.has(a.file_id)) aliasesByFile.set(a.file_id, new Map());
    if (!aliasesByFile.get(a.file_id).has(a.name)) aliasesByFile.get(a.file_id).set(a.name, a.target);
  }

  const topByFile = new Map(); const membersByFile = new Map(); const globalTop = new Map(); const globalMethods = new Map();
  for (const s of syms) {
    if (s.parent_id == null) {
      if (!topByFile.has(s.file_id)) topByFile.set(s.file_id, new Map());
      const m = topByFile.get(s.file_id);
      if (!m.has(s.name) || (s.exported && !m.get(s.name).exported)) m.set(s.name, s);
      if (s.kind === 'function' || s.kind === 'class') {
        if (!globalTop.has(s.name)) globalTop.set(s.name, []);
        globalTop.get(s.name).push(s);
      }
    } else {
      const parent = symById.get(s.parent_id);
      if (parent) {
        if (!membersByFile.has(s.file_id)) membersByFile.set(s.file_id, new Map());
        const pm = membersByFile.get(s.file_id);
        if (!pm.has(parent.name)) pm.set(parent.name, new Map());
        if (!pm.get(parent.name).has(s.name)) pm.get(parent.name).set(s.name, s);
      }
      if (s.kind === 'method') {
        if (!globalMethods.has(s.name)) globalMethods.set(s.name, []);
        globalMethods.get(s.name).push(s);
      }
    }
  }
  const exportsByFile = new Map();
  for (const e of exportsRows) {
    if (!exportsByFile.has(e.file_id)) exportsByFile.set(e.file_id, new Map());
    if (!exportsByFile.get(e.file_id).has(e.exported_name)) exportsByFile.get(e.file_id).set(e.exported_name, e.local_name);
  }

  // ---------- resolve import -> file + bindings ----------
  const bindings = new Map(); const reexports = new Map(); const stars = new Map();
  const updImp = db.prepare('UPDATE imports SET resolved_file_id=? WHERE id=?');
  const importEdges = new Map(); // key src|dst -> edge
  const unresolvedImports = [];
  for (const im of imports) {
    const file = fileById.get(im.file_id);
    let r = resolveSpec(file, im.spec, im.kind);
    let target = r.file;
    // Python: from pkg import submodule
    if (file.lang === 'py' && im.kind === 'named' && r.rel !== undefined) {
      const m = /^(\.*)(.*)$/.exec(im.spec);
      const level = m[1].length; const rest = m[2].replace(/\./g, '/');
      let bases;
      if (level > 0) { let b = path.posix.dirname(file.path); for (let i = 1; i < level; i++) b = path.posix.dirname(b); bases = [b === '.' ? '' : b]; } else bases = ['', path.posix.dirname(file.path) === '.' ? '' : path.posix.dirname(file.path), 'src'];
      for (const b of bases) {
        const pre = [b, rest].filter(Boolean).join('/');
        const sub = firstFile([`${pre ? pre + '/' : ''}${im.imported_name}.py`, `${pre ? pre + '/' : ''}${im.imported_name}/__init__.py`]);
        if (sub) { target = sub; im.kind = 'namespace'; im.imported_name = '*'; break; }
      }
    }
    if (target) updImp.run(target.id, im.id); else updImp.run(null, im.id);
    im.target = target?.id ?? null;
    if (target) {
      const key = `${im.file_id}|${target.id}`;
      if (!importEdges.has(key) && target.id !== im.file_id) importEdges.set(key, { src: im.file_id, dst: target.id, name: im.spec, line: im.line });
    } else if (im.spec && (im.spec.startsWith('.') || im.kind === 'script') && !/^(https?:)?\/\//i.test(im.spec)) {
      unresolvedImports.push(im);
    }
    if (im.local_name && (im.kind === 'named' || im.kind === 'default' || im.kind === 'namespace')) {
      if (!bindings.has(im.file_id)) bindings.set(im.file_id, new Map());
      bindings.get(im.file_id).set(im.local_name, { kind: im.kind, target: im.target, imported: im.imported_name, spec: im.spec });
    } else if (im.kind === 'reexport') {
      if (!reexports.has(im.file_id)) reexports.set(im.file_id, []);
      reexports.get(im.file_id).push({ local: im.local_name, imported: im.imported_name, target: im.target });
    } else if (im.kind === 'reexport-all' && im.target) {
      if (!stars.has(im.file_id)) stars.set(im.file_id, []);
      stars.get(im.file_id).push(im.target);
    }
  }

  // ---------- lookup helpers ----------
  function findExported(fileId, name, depth = 0) {
    if (fileId == null || depth > 6) return null;
    const exp = exportsByFile.get(fileId)?.get(name);
    const top = topByFile.get(fileId);
    if (exp != null) {
      const s = top?.get(exp);
      if (s) return { sym: s, conf: 1 };
      const b = bindings.get(fileId)?.get(exp);
      if (b?.target) { const r = findExported(b.target, b.imported === '*' ? name : b.imported, depth + 1); if (r) return r; }
    }
    for (const rx of reexports.get(fileId) ?? []) {
      if (rx.local === name && rx.target) { const r = findExported(rx.target, rx.imported, depth + 1); if (r) return r; }
    }
    const t = top?.get(name);
    if (t) return { sym: t, conf: t.exported ? 1 : 0.85 };
    for (const st of stars.get(fileId) ?? []) { const r = findExported(st, name, depth + 1); if (r) return r; }
    return null;
  }
  function uniqueTop(name, kinds) {
    const c = (globalTop.get(name) ?? []).filter((s) => !kinds || kinds.includes(s.kind));
    return c;
  }
  // global-unique ใช้ได้เฉพาะ "สคริปต์ browser แบบ global": ผู้เรียกเป็น html หรือ js ที่ถูกโหลดด้วย <script src> และไม่มี import/require,
  // เป้าหมายเป็น html หรือ js ที่ถูกโหลดด้วย <script src> เช่นกัน (ภาษาเดียวกัน) — โค้ดแบบ module ต้องมี import ชัดเจนเท่านั้น
  const scriptTargets = new Set(imports.filter((i) => i.kind === 'script' && i.target).map((i) => i.target));
  const moduleImporters = new Set(imports.filter((i) => i.kind !== 'script').map((i) => i.file_id));
  const fam = (l) => (l === 'py' ? 'py' : l === 'sql' ? 'sql' : 'js');
  const isScriptCtx = (fid) => { const f = fileById.get(fid); return f.lang === 'html' || (f.lang === 'js' && scriptTargets.has(fid) && !moduleImporters.has(fid)); };
  function scriptGlobals(fid, name, kinds) {
    if (!isScriptCtx(fid)) return [];
    return uniqueTop(name, kinds).filter((s) => { const tf = fileById.get(s.file_id); return tf.lang === 'html' || scriptTargets.has(tf.id); });
  }
  function resolveClassRef(fileId, name) {
    const local = topByFile.get(fileId)?.get(name);
    if (local && (local.kind === 'class' || local.kind === 'object')) return local;
    const b = bindings.get(fileId)?.get(name);
    if (b?.target) { const r = findExported(b.target, b.imported); if (r) return r.sym; }
    const c = scriptGlobals(fileId, name, ['class']);
    return c.length === 1 ? c[0] : null;
  }
  function findMethod(classSym, name, depth = 0) {
    if (!classSym || depth > 6) return null;
    const m = membersByFile.get(classSym.file_id)?.get(classSym.name)?.get(name);
    if (m) return m;
    if (classSym.extends_name) {
      const parent = resolveClassRef(classSym.file_id, classSym.extends_name);
      if (parent && parent.id !== classSym.id) return findMethod(parent, name, depth + 1);
    }
    return null;
  }

  // ไฟล์ที่เข้าถึงได้ทาง import (transitive) — cache ต่อไฟล์ ใช้เฉพาะตอนมี heuristic candidate
  const importAdj = new Map();
  for (const e of importEdges.values()) { if (!importAdj.has(e.src)) importAdj.set(e.src, []); importAdj.get(e.src).push(e.dst); }
  const reachCache = new Map();
  function reachableFrom(fid) {
    let r = reachCache.get(fid);
    if (r) return r;
    r = new Set(); const stack = [fid];
    while (stack.length) { for (const n of importAdj.get(stack.pop()) ?? []) if (!r.has(n)) { r.add(n); stack.push(n); } }
    reachCache.set(fid, r);
    return r;
  }

  // ---------- ชนิดของ receiver (JSDoc/TS/annotation/new/return type) ----------
  const REASON_OF_SRC = { jsdoc: 'jsdoc-type', ts: 'ts-type', new: 'local-new', ret: 'return-type', 'ret-await': 'return-type', pyann: 'py-annotation', pycall: 'py-new' };
  const CONF_OF_SRC = { jsdoc: 0.8, ts: 0.85, new: 0.85, ret: 0.75, 'ret-await': 0.75, pyann: 0.85, pycall: 0.85 };
  const uniq = (a) => [...new Map(a.map((x) => [x.id, x])).values()];
  const isClassLike = (s) => s && (s.kind === 'class' || s.kind === 'object');
  function classesOfType(fileId, text, unwrap, depth = 0) {
    const pt = parseTypeText(text, { unwrapPromise: unwrap });
    const out = [];
    for (const n of pt.names) {
      if (n.spec) {
        const r = resolveSpec(fileById.get(fileId), n.spec, 'named');
        const e = r.file ? findExported(r.file.id, n.name) : null;
        if (e && isClassLike(e.sym)) out.push(e.sym);
        continue;
      }
      const alias = depth < 3 ? aliasesByFile.get(fileId)?.get(n.name) : null;
      if (alias && alias !== text) { out.push(...classesOfType(fileId, alias, false, depth + 1)); continue; }
      const cls = resolveClassRef(fileId, n.name);
      if (isClassLike(cls)) out.push(cls);
    }
    return uniq(out);
  }
  // ฟังก์ชันระดับบนที่ชื่อนี้ (ไฟล์เดียวกัน หรือผ่าน import) — ใช้หา return type
  function functionByName(fileId, name) {
    const local = topByFile.get(fileId)?.get(name);
    if (local && (local.kind === 'function' || local.kind === 'method')) return local;
    const b = bindings.get(fileId)?.get(name);
    if (b?.target && b.kind !== 'namespace') { const r = findExported(b.target, b.kind === 'default' ? 'default' : b.imported); if (r && r.sym.kind === 'function') return r.sym; }
    return null;
  }
  /** คืน { classes, reason, conf, src } — classes ว่าง = รู้ว่ามีชนิดแต่ไม่ใช่ class ในโปรเจกต์ (primitive/library/container) */
  function receiverClasses(F, c) {
    const src = c.recv_src; let classes = []; let reason = REASON_OF_SRC[src] ?? 'typed'; let conf = CONF_OF_SRC[src] ?? 0.7;
    // known = รู้ชนิดแน่ชัด (annotation/new) หรือหาชนิดผลลัพธ์ของฟังก์ชันได้ — ถ้าไม่รู้ ปล่อยให้ heuristic เดิมทำงานต่อ (กัน recall ตก)
    let known = src === 'jsdoc' || src === 'ts' || src === 'pyann' || src === 'new';
    if (src === 'jsdoc' || src === 'ts' || src === 'pyann') classes = classesOfType(F, c.recv_type, false);
    else if (src === 'new' || src === 'pycall') {
      const cls = resolveClassRef(F, c.recv_type);
      if (isClassLike(cls)) { classes = [cls]; known = true; }
      else if (src === 'pycall') { // x = f() ที่ f มี -> Type
        const fn = functionByName(F, c.recv_type);
        if (fn?.ret_type) { classes = classesOfType(fn.file_id, fn.ret_type, false); reason = 'return-type'; conf = 0.75; known = true; }
      }
    } else if (src === 'ret' || src === 'ret-await') {
      const fn = functionByName(F, c.recv_type);
      if (fn?.ret_type) { classes = classesOfType(fn.file_id, fn.ret_type, src === 'ret-await'); known = true; }
    }
    if (classes.length > 1) { reason += '-union'; conf = 0.6; } // union: ไม่รู้ว่าเป็นตัวไหน → ความมั่นใจต่ำกว่าเกณฑ์ impact
    return { classes, reason, conf, known };
  }

  // ---------- resolve calls ----------
  // callUnknown: call ที่ไม่ได้ edge เลย แยกสาเหตุ (ไม่ทิ้งเงียบ) — local/external-package/common-method/unknown-receiver/ฯลฯ
  const edges = [];
  const callUnknown = {};
  const unk = (k) => { callUnknown[k] = (callUnknown[k] ?? 0) + 1; };
  for (const c of calls) {
    const caller = c.caller_id != null ? symById.get(c.caller_id) : null;
    const F = c.file_id;
    const before = edges.length;
    const mk = (dst, conf, reason) => edges.push({ kind: 'call', src_file: F, src_sym: c.caller_id, dst_file: dst.file_id, dst_sym: dst.id, name: c.name, line: c.line, conf, resolved: 1, reason });
    const unres = (reason) => edges.push({ kind: 'call', src_file: F, src_sym: c.caller_id, dst_file: null, dst_sym: null, name: c.qualifier ? `${c.qualifier}.${c.name}` : c.name, line: c.line, conf: 0, resolved: 0, reason });
    const done = (why) => { if (edges.length === before) unk(why); };

    if (!c.qualifier) {
      if (c.is_local) { unk('local'); continue; } // ตัวแปร/พารามิเตอร์/ฟังก์ชันซ้อนภายใน — ไม่ใช่ symbol ระดับ repo
      const local = topByFile.get(F)?.get(c.name);
      if (local && local.name !== 'default') { mk(local, 0.95, 'same-file'); continue; }
      const b = bindings.get(F)?.get(c.name);
      if (b) {
        if (!b.target) { unk('external-package'); continue; } // package ภายนอก
        if (b.kind === 'namespace') { unk('namespace-call'); continue; }
        const r = findExported(b.target, b.kind === 'default' ? 'default' : b.imported);
        if (r) mk(r.sym, 0.95 * r.conf, 'import'); else unres('import-target-missing');
        continue;
      }
      const g = scriptGlobals(F, c.name);
      if (g.length === 1) mk(g[0], 0.5, 'global-unique');
      else if (g.length > 1) unres('ambiguous');
      else unk('unknown-bare');
      continue;
    }

    const q = c.qualifier; const head = q.split('.')[0];
    if (q === 'this' || q === 'self' || q === 'cls' || q === 'super') {
      const cls = caller?.parent_id != null ? symById.get(caller.parent_id) : null;
      if (cls) {
        let m = null;
        if (q === 'super') { const p = cls.extends_name ? resolveClassRef(cls.file_id, cls.extends_name) : null; m = p ? findMethod(p, c.name) : null; }
        else m = findMethod(cls, c.name);
        if (m) mk(m, 0.9, q === 'super' ? 'super-method' : 'this-method');
      }
      done('this-method-missing');
      continue;
    }
    if (q.startsWith('new ')) {
      const cls = resolveClassRef(F, q.slice(4));
      const m = cls ? findMethod(cls, c.name) : null;
      if (m) mk(m, 0.85, 'new-instance-method');
      done('new-method-missing');
      continue;
    }
    const lq = !!c.is_local; // หัว qualifier เป็นตัวแปร/พารามิเตอร์ภายใน
    // receiver ที่รู้ชนิดจาก JSDoc / TS annotation / Python annotation / new / return type
    if (lq && c.recv_type && q === head) {
      const rc = receiverClasses(F, c);
      if (rc.known) {
        for (const cls of rc.classes) { const m = findMethod(cls, c.name); if (m) mk(m, rc.conf, rc.reason); }
        done(rc.classes.length ? 'typed-method-missing' : 'typed-non-project'); // รู้ชนิดแล้ว = ห้ามใช้ heuristic ชื่อ method ซ้ำซ้อน
        continue;
      }
    }
    const b = q === '?' || lq ? null : bindings.get(F)?.get(q);
    if (b) {
      if (!b.target) { unk('external-package'); continue; }
      if (b.kind === 'namespace') {
        const r = findExported(b.target, c.name);
        if (r) mk(r.sym, 0.95 * r.conf, 'namespace'); else unres('import-target-missing');
      } else {
        const r = findExported(b.target, b.kind === 'default' ? 'default' : b.imported);
        if (r) {
          let m = null;
          if (r.sym.kind === 'class' || r.sym.kind === 'object') m = findMethod(r.sym, c.name);
          if (m) mk(m, 0.85, 'imported-class-method');
        }
        done('imported-non-class');
      }
      continue;
    }
    if (q === head && !lq) {
      const local = topByFile.get(F)?.get(q);
      if (local && (local.kind === 'class' || local.kind === 'object')) {
        const m = findMethod(local, c.name);
        if (m) { mk(m, 0.9, 'local-class-method'); continue; }
      }
      // ลองผ่านชื่อคลาสแบบ global (เช่น Foo.bar() ใน html script)
      const cg = scriptGlobals(F, q, ['class']);
      if (cg.length === 1) { const m = findMethod(cg[0], c.name); if (m) { mk(m, 0.6, 'global-class-method'); continue; } }
    }
    if (!COMMON_METHODS.has(c.name)) {
      // heuristic: method ชื่อนั้นต้องอยู่ในภาษาตระกูลเดียวกัน และ "เข้าถึงได้" จากไฟล์ผู้เรียก (ไฟล์เดียวกัน หรืออยู่ปลายทางของ import แบบ transitive)
      // — วัดมือบน pi-system พบว่า heuristic ที่ผิดล้วนเป็นกรณีวัตถุของ library/โมดูลอื่นที่ชื่อ method ตรงกับ class ในโปรเจกต์ที่ผู้เรียกไม่ได้ import
      const myFam = fam(fileById.get(F).lang);
      const reach = reachableFrom(F);
      const ms = (globalMethods.get(c.name) ?? []).filter((m) => fam(fileById.get(m.file_id).lang) === myFam && (m.file_id === F || reach.has(m.file_id)));
      if (ms.length === 1) mk(ms[0], 0.4, 'heuristic-method');
      done(ms.length > 1 ? 'ambiguous-receiver' : 'unknown-receiver');
    } else done('common-method');
  }

  // ---------- SQL: refs -> edges (kind 'ref') ----------
  const sqlSyms = syms.filter((s) => fileById.get(s.file_id)?.lang === 'sql' && s.parent_id == null);
  const sqlByQ = new Map(); const sqlByName = new Map();
  for (const s of sqlSyms) {
    const kq = s.qname.toLowerCase(); const kn = s.name.toLowerCase();
    if (!sqlByQ.has(kq)) sqlByQ.set(kq, []); sqlByQ.get(kq).push(s);
    if (!sqlByName.has(kn)) sqlByName.set(kn, []); sqlByName.get(kn).push(s);
  }
  const refRows = db.prepare('SELECT * FROM refs').all();
  const refEdges = []; const seenRefEdge = new Set(); const sqlStat = { refs: refRows.length, resolved: 0, external: 0, weakIgnored: 0, ambiguous: 0 };
  for (const r of refRows) {
    const want = r.rkind === 'trigger-exec' ? ['function'] : ['table', 'view'];
    const lname = r.name.toLowerCase();
    let cands = (sqlByQ.get(lname) ?? []).filter((s) => want.includes(s.kind)); let conf = 1;
    // ref มี schema แต่ไม่มีนิยามชื่อเดียวกัน (เช่น boq.projects ที่ไฟล์นิยามเป็น `projects` เฉย ๆ): ใช้ได้เฉพาะนิยามที่ไม่ระบุ schema — ไม่ข้ามไปหา schema อื่น (public.projects)
    if (!cands.length && lname.includes('.')) { cands = (sqlByName.get(lname.split('.').pop()) ?? []).filter((s) => want.includes(s.kind) && !s.qname.includes('.')); conf = 0.7; }
    if (!cands.length && !lname.includes('.')) cands = (sqlByName.get(lname) ?? []).filter((s) => want.includes(s.kind));
    const sameFile = cands.filter((s) => s.file_id === r.file_id);
    let chosen = []; let reason = `sql-${r.rkind}`;
    if (sameFile.length) {
      const before2 = sameFile.filter((s) => s.line <= r.line);
      chosen = [before2.length ? before2[before2.length - 1] : sameFile[0]]; // นิยามล่าสุดก่อนจุดอ้างถึง
    } else if (cands.length === 1) chosen = cands;
    else if (cands.length > 1) { chosen = cands; conf = Math.min(conf, 0.5); reason += '-ambiguous'; sqlStat.ambiguous++; }
    if (!chosen.length) {
      if (r.strong) { sqlStat.external++; refEdges.push({ src_file: r.file_id, src_sym: r.src_symbol_id, dst_file: null, dst_sym: null, name: r.name, line: r.line, conf: 0, resolved: 0, reason: `sql-${r.rkind}-external` }); }
      else sqlStat.weakIgnored++;
      continue;
    }
    for (const d of chosen) {
      if (d.id === r.src_symbol_id) continue;
      const key = `${r.src_symbol_id ?? 'f' + r.file_id}|${d.id}|${r.rkind}`;
      if (seenRefEdge.has(key)) continue; seenRefEdge.add(key);
      sqlStat.resolved++;
      refEdges.push({ src_file: r.file_id, src_sym: r.src_symbol_id, dst_file: d.file_id, dst_sym: d.id, name: r.name, line: r.line, conf, resolved: 1, reason });
    }
  }

  // ---------- เขียน edges ----------
  db.exec('DELETE FROM edges');
  const ins = db.prepare('INSERT INTO edges(kind,src_file_id,src_symbol_id,dst_file_id,dst_symbol_id,name,line,confidence,resolved,reason) VALUES(?,?,?,?,?,?,?,?,?,?)');
  for (const e of importEdges.values()) ins.run('import', e.src, null, e.dst, null, e.name, e.line, 1, 1, 'import');
  for (const im of unresolvedImports) ins.run('import', im.file_id, null, null, null, im.spec, im.line, 0, 0, 'not-found');
  for (const e of edges) ins.run(e.kind, e.src_file, e.src_sym, e.dst_file, e.dst_sym, e.name, e.line, e.conf, e.resolved, e.reason);
  for (const e of refEdges) ins.run('ref', e.src_file, e.src_sym, e.dst_file, e.dst_sym, e.name, e.line, e.conf, e.resolved, e.reason);
  const unknownTotal = Object.values(callUnknown).reduce((a, b) => a + b, 0);
  return {
    importEdges: importEdges.size, unresolvedImports: unresolvedImports.length,
    callEdgesResolved: edges.filter((e) => e.resolved).length, callEdgesUnresolved: edges.filter((e) => !e.resolved).length, callsRaw: calls.length,
    callUnknown: { total: unknownTotal, byReason: callUnknown }, sql: sqlStat,
  };
}
