// คำสั่งของ CLI — แต่ละคำสั่งคืน { text, json, exitCode } ให้ cli.mjs พิมพ์
import fs from 'node:fs';
import path from 'node:path';
import { openDb, closeDb, resolveDbPath, getMeta, isLockError, busyTimeoutMs } from './db.mjs';
import { initProject, syncProject, checkStale, projectRoot } from './sync.mjs';
import * as Q from './query.mjs';
import { buildGraph, toMermaid, toGraphML, toJson, diffGraphs } from './export.mjs';
import { formatProjects, loadRegistry } from './projects.mjs';
import { die, VERSION, SCHEMA_VERSION } from './util.mjs';

const DEFAULT_MIN_CONF = 0.8; // ค่าเริ่มต้นของ impact/affected (เฉพาะ call edge; import edge นับเสมอ)
const loc = (path_, line) => `${path_}:${line}`;
const conf = (c) => (c < 0.8 ? ` ~${c.toFixed(2)}` : '');
const num = (v, d) => { const n = Number(v); return Number.isFinite(n) && v !== undefined ? n : d; };

function open(opts) {
  const dbFile = resolveDbPath({ db: opts.db, root: opts.root });
  const db = openDb(dbFile);
  (opts._dbs ??= []).push(db); // guard() ปิดให้เสมอ แม้เกิด error ระหว่างทาง
  const root = opts.root ? path.resolve(opts.root) : projectRoot(db);
  if (opts['auto-sync']) autoSyncIfStale(db, root, opts);
  return { db, dbFile, root };
}

/** Auto-sync: เช็ก size/mtime แบบเร็ว (ไม่อ่านไฟล์); ถ้ามีไฟล์เปลี่ยน/ใหม่/ลบ จึง incremental sync ก่อนตอบ */
function autoSyncIfStale(db, root, opts) {
  const t0 = performance.now();
  const s = checkStale(db, root);
  const info = { checked: true, checkMs: Math.round(performance.now() - t0), added: s.added, changed: s.changed, removed: s.removed, synced: false };
  if (s.stale) {
    try {
      const st = syncProject(db, root);
      info.synced = true; info.syncMs = st.ms; info.added = st.added; info.changed = st.changed; info.removed = st.removed;
    } catch (e) {
      if (!isLockError(e)) throw e;
      // โปรเซสอื่นถือ lock เขียน DB อยู่เกิน busy_timeout: ไม่ล้ม — ข้าม sync แล้วตอบจาก index เดิม (SQLite rollback ให้แล้ว) พร้อมเตือน stale
      info.synced = false; info.skipped = 'locked'; info.stale = { added: s.added, changed: s.changed, removed: s.removed };
      opts._warn = `⚠ auto-sync ข้ามไป: ฐานข้อมูล index ถูกล็อกโดยโปรเซสอื่น (รอ ${busyTimeoutMs()} ms แล้ว) — ตอบจาก index เดิม อาจ stale (ไฟล์ใหม่ ${s.added} · เปลี่ยน ${s.changed} · ลบ ${s.removed}) ลองใหม่ภายหลังหรือรัน \`lunggraph sync\``;
    }
  }
  opts._autoSync = info;
  opts['no-check'] = true; // ไม่ต้องเตือน stale ซ้ำ
}

function unknownBreakdown(u) {
  const e = Object.entries(u.byReason ?? {}).sort((a, b) => b[1] - a[1]);
  return e.length ? ` (${e.map(([k, v]) => `${k} ${v}`).join(' · ')})` : '';
}

function lockedMessage() {
  return `ฐานข้อมูล index ถูกล็อกโดยโปรเซสอื่น (รอ ${busyTimeoutMs()} ms แล้ว) — ลองใหม่อีกครั้งภายหลัง หรือตรวจว่ามีคำสั่ง sync/init ค้างอยู่`;
}

/** เรียกคำสั่งแบบ in-process (ใช้ร่วมกันระหว่าง CLI และ MCP) — แนบสถานะ auto-sync ไปกับผลลัพธ์ */
export function runCommand(name, opts, pos = []) {
  const fn = { init: cmdInit, sync: cmdSync, status: cmdStatus, explore: cmdExplore, node: cmdNode, callers: cmdCallers, callees: cmdCallees,
    impact: cmdImpact, affected: cmdAffected, cycles: cmdCycles, export: cmdExport, diff: cmdDiff, projects: _cmdProjects }[name];
  if (!fn) die(`ไม่รู้จักคำสั่ง ${name}`);
  let r;
  try { r = fn(opts, pos); } catch (e) {
    if (isLockError(e)) die(lockedMessage(), 2); // ไม่ปล่อย stack trace ของ SQLite ออกไป
    throw e;
  }
  const a = opts._autoSync;
  if (opts._warn) r.stderr = [opts._warn, r.stderr].filter(Boolean).join('\n');
  if (a) {
    r.autoSync = a;
    if (a.synced) r.text = `🔄 auto-sync: เพิ่ม ${a.added} · เปลี่ยน ${a.changed} · ลบ ${a.removed} (${a.syncMs} ms)\n${r.text ?? ''}`;
    if (r.json && typeof r.json === 'object' && !Array.isArray(r.json)) r.json.autoSync = a;
  }
  return r;
}

function staleLine(db, root, opts) {
  if (opts['no-check']) return null;
  const s = checkStale(db, root);
  return s.stale ? `⚠ index อาจเก่า (ไฟล์ใหม่ ${s.added} · เปลี่ยน ${s.changed} · ลบ ${s.removed}) — รัน \`lunggraph sync\`` : null;
}

/** จำกัด output รวมไม่เกิน maxLines บรรทัด (รวมบรรทัดแจ้งการตัด) และปิด code fence ที่ค้างอยู่ */
function capOutput(lines, maxLines, notice) {
  let out = lines;
  if (lines.length > maxLines - 1) {
    out = lines.slice(0, Math.max(1, maxLines - 2));
    if (out.filter((l) => l.startsWith('```')).length % 2 === 1) {
      if (out[out.length - 1].startsWith('```')) out.pop(); // เหลือแต่ fence เปิดโดดๆ -> ตัดทิ้ง
      else out[out.length - 1] = '```';
    }
  }
  return [...out, notice];
}

function cap(list, limit, fmt) {
  const out = list.slice(0, limit).map(fmt);
  if (list.length > limit) out.push(`  … อีก ${list.length - limit} รายการ (เพิ่ม --limit)`);
  return out;
}

function fmtSym(s) { return `${loc(s.path, s.line)}  ${s.kind} ${s.qname}`; }
function fmtSymRange(s) { return `${loc(s.path, s.line)}${s.end_line && s.end_line !== s.line ? `-${s.end_line}` : ''}  ${s.kind} ${s.qname}`; }

const callerLine = (c) => `  ${loc(c.src_path, c.line)}  ${c.src_qname ?? '<module>'}${conf(c.confidence)}`;
const calleeLine = (c) => `  ${loc(c.dst_path, c.dst_line)}  ${c.dst_qname}  (เรียกที่บรรทัด ${c.line})${conf(c.confidence)}`;

function targetsOrFail(db, root, spec) {
  const t = Q.resolveTargets(db, spec, root);
  return t;
}

// ---------------------------------------------------------------- init / sync / status
function _cmdInit(opts, pos) {
  const root = path.resolve(pos[0] ?? opts.root ?? process.cwd());
  if (!fs.existsSync(root) || !fs.statSync(root).isDirectory()) die(`ไม่พบโฟลเดอร์โปรเจกต์: ${root}`);
  const dbFile = resolveDbPath({ db: opts.db, root });
  const { db, stat } = initProject(dbFile, root);
  (opts._dbs ??= []).push(db);
  // ให้ .lunggraph ถูก ignore เสมอเมื่อ DB อยู่ใน root
  if (path.dirname(dbFile).endsWith('.lunggraph')) {
    try { fs.writeFileSync(path.join(path.dirname(dbFile), '.gitignore'), '*\n'); } catch { /* ignore */ }
  }
  const st = Q.statusInfo(db);
  closeDb(db);
  const json = { root, db: dbFile, ms: stat.ms, added: stat.added, ...st, resolve: stat.resolve, skipped: stat.skipped, pyWarning: stat.pyWarning };
  const lines = [
    `✅ สร้าง index เสร็จ (${stat.ms} ms)`, `root: ${root}`, `db:   ${dbFile}`,
    `ไฟล์ ${st.files} · symbol ${st.symbols} · edge ${st.edges} (import ${st.importEdges}, call ${st.callEdgesResolved} resolved / ${st.callEdgesUnresolved} unresolved)`,
  ];
  lines.push(`call ที่ไม่มี edge ${st.callUnknown.total}${unknownBreakdown(st.callUnknown)}`);
  if (st.refEdgesResolved || st.refEdgesUnresolved) lines.push(`SQL ref: resolved ${st.refEdgesResolved} · external ${st.refEdgesUnresolved}`);
  if (stat.parseErrors) lines.push(`⚠ ไฟล์ที่มี syntax error ระหว่าง parse: ${st.filesWithParseErrors} ไฟล์ (ข้ามส่วนที่ parse ไม่ได้)`);
  if (stat.pyWarning) lines.push(`⚠ ${stat.pyWarning}`);
  return { text: lines.join('\n'), json };
}

function _cmdSync(opts) {
  const { db, dbFile, root } = open(opts);
  const stat = syncProject(db, root, { full: !!opts.full });
  const st = Q.statusInfo(db);
  closeDb(db);
  const text = `🔄 sync เสร็จ (${stat.ms} ms): เพิ่ม ${stat.added} · เปลี่ยน ${stat.changed} · ลบ ${stat.removed} · ไม่เปลี่ยน ${stat.unchanged}\nไฟล์ ${st.files} · symbol ${st.symbols} · edge ${st.edges}${stat.pyWarning ? '\n⚠ ' + stat.pyWarning : ''}`;
  return { text, json: { db: dbFile, root, ...stat, ...st } };
}

function _cmdStatus(opts) {
  const { db, dbFile, root } = open(opts);
  const st = Q.statusInfo(db);
  const stale = checkStale(db, root);
  const meta = { toolVersion: getMeta(db, 'tool_version'), schemaVersion: getMeta(db, 'schema_version'), lastSync: getMeta(db, 'last_sync') };
  closeDb(db);
  const json = { db: dbFile, root, ...meta, programVersion: VERSION, programSchema: SCHEMA_VERSION, ...st, stale };
  const text = [
    `db:     ${dbFile}`, `root:   ${root}`,
    `เวอร์ชัน: โปรแกรม ${VERSION} · index สร้างด้วย ${meta.toolVersion} · schema ${meta.schemaVersion}`,
    `sync ล่าสุด: ${meta.lastSync}`,
    `ไฟล์ ${st.files} (${Object.entries(st.languages).map(([k, v]) => `${k}:${v}`).join(' ')}) · symbol ${st.symbols} · edge ${st.edges}`,
    `  import resolved ${st.importEdges} · unresolved ${st.unresolvedImports} · call resolved ${st.callEdgesResolved} · unresolved ${st.callEdgesUnresolved} · call ดิบ ${st.callsRaw}`,
    `  call ที่ไม่มี edge: ${st.callUnknown.total}${unknownBreakdown(st.callUnknown)} · edge ที่มาจากชนิดตัวแปร (JSDoc/TS/annotation/new) ${st.typedReceiverEdges}`,
    ...(st.refEdgesResolved || st.refEdgesUnresolved ? [`  SQL ref: resolved ${st.refEdgesResolved} · unresolved(external) ${st.refEdgesUnresolved}`] : []),
    `ไฟล์ที่ parse มีปัญหา: ${st.filesWithParseErrors}${st.filesPyPending ? ` · ไฟล์ .py ที่รอลอง Python ใหม่ ${st.filesPyPending} (ติดตั้ง Python แล้วรัน sync)` : ''}`,
    stale.stale ? `สถานะ: ⚠ STALE (ใหม่ ${stale.added} · เปลี่ยน ${stale.changed} · ลบ ${stale.removed}) — รัน sync` : 'สถานะ: ✅ ล่าสุด (ไม่ stale)',
  ].join('\n');
  return { text, json };
}

// ---------------------------------------------------------------- explore
function _cmdExplore(opts, pos) {
  const query = pos.join(' ').trim();
  if (!query) die('ใช้: lunggraph explore "<คำค้น>"');
  const { db, root } = open(opts);
  const limit = num(opts.limit, 5); const maxLines = num(opts['max-lines'], 120); const snip = num(opts['snippet-lines'], 15);
  const results = Q.search(db, query, limit);
  const stale = staleLine(db, root, opts);
  const items = results.map((r) => {
    const src = Q.readLines(root, r.path, r.line, Math.min(r.end_line ?? r.line, r.line + snip - 1));
    const cs = Q.callers(db, [r.id], { limit: 100 });
    const ce = Q.callees(db, [r.id], { limit: 100 });
    const imp = Q.impactOfSymbols(db, [r.id], 3, DEFAULT_MIN_CONF);
    const testFiles = Q.affected(db, root, [r.path]).matched.map((f) => f.path);
    return { symbol: r, snippet: src, snippetTruncated: (r.end_line ?? r.line) > r.line + snip - 1, callers: cs, callees: ce.resolved, unresolvedCallees: ce.unresolved.length,
      impact: { direct: cs.length, transitive: imp.symbols.length, files: imp.fileIds.length, tests: testFiles } };
  });
  const header = [`# explore "${query}" — พบ ${results.length} symbol`]; if (stale) header.push(stale);
  const blocks = items.map((it, i) => {
    const blk = [];
    const s = it.symbol;
    blk.push('', `## ${i + 1}. ${fmtSymRange(s)}  [match: ${s.match}]`);
    if (it.snippet) {
      blk.push('```');
      for (const l of it.snippet.lines) blk.push(`${String(l.n).padStart(5)}| ${l.text}`);
      if (it.snippetTruncated) blk.push('      … (ตัด snippet — ใช้ `node` ดูทั้งหมด)');
      blk.push('```');
    } else blk.push('(อ่านไฟล์ไม่ได้ — อาจถูกลบ ลอง sync)');
    blk.push(`callers (${it.callers.length}):`, ...(it.callers.length ? cap(it.callers, 5, callerLine) : ['  -']));
    blk.push(`callees (${it.callees.length}${it.unresolvedCallees ? ` + unresolved ${it.unresolvedCallees}` : ''}):`, ...(it.callees.length ? cap(it.callees, 5, calleeLine) : ['  -']));
    blk.push(`impact: ผู้เรียกตรง ${it.impact.direct} · ทางอ้อม(≤3) ${it.impact.transitive} symbol · ${it.impact.files} ไฟล์ · test ที่เกี่ยวข้อง ${it.impact.tests.length}`);
    return blk;
  });
  // ใส่ทีละ symbol ตามลำดับให้อยู่ใน --max-lines (เผื่อ 1 บรรทัดสำหรับแจ้งการตัด); symbol แรกยาวเกินก็แสดงบางส่วน
  let lines = [...header]; let shown = 0; let firstCut = false;
  for (const blk of blocks) {
    if (lines.length + blk.length <= maxLines - 1) { lines.push(...blk); shown++; continue; }
    if (shown === 0) { lines.push(...blk); shown = 1; firstCut = true; }
    break;
  }
  const hidden = blocks.length - shown;
  if (hidden > 0 || firstCut) {
    const parts = [];
    if (hidden > 0) parts.push(`ไม่ได้แสดงอีก ${hidden} symbol`);
    if (firstCut) parts.push('symbol แรกถูกตัดบางส่วน');
    lines = capOutput(lines, maxLines, `… ตัดผลตาม --max-lines ${maxLines}: ${parts.join(' · ')} — ใช้ \`node <ชื่อ>\` หรือเพิ่ม --max-lines`);
  }
  if (!results.length) lines.push('ไม่พบ symbol ที่ตรง — ลองคำค้นอื่น หรือรัน sync');
  closeDb(db);
  return { text: lines.join('\n'), json: { query, stale: !!stale, truncated: hidden, firstSymbolCut: firstCut, results: items }, exitCode: results.length ? 0 : 1 };
}

// ---------------------------------------------------------------- node
function _cmdNode(opts, pos) {
  const spec = pos.join(' ').trim();
  if (!spec) die('ใช้: lunggraph node <symbol|file>');
  const { db, root } = open(opts);
  const maxLines = num(opts['max-lines'], 80);
  const t = targetsOrFail(db, root, spec);
  const stale = staleLine(db, root, opts);
  const lines = []; if (stale) lines.push(stale);
  let json;
  if (t.file) {
    const f = t.file;
    let from = 1; let to = maxLines;
    if (opts.lines) { const m = /^(\d+)(?:-(\d+))?$/.exec(opts.lines); if (!m) die('รูปแบบ --lines ต้องเป็น a-b เช่น 10-40'); from = Number(m[1]); to = m[2] ? Number(m[2]) : from + maxLines - 1; }
    to = Math.min(to, from + Math.max(3, maxLines - 12) - 1);
    const src = Q.readLines(root, f.path, from, to);
    const syms = db.prepare('SELECT qname,kind,line FROM symbols WHERE file_id=? ORDER BY line').all(f.id);
    const deps = Q.dependentsOf(db, [f.id], 1); const imports = db.prepare("SELECT COUNT(*) c FROM edges WHERE kind='import' AND resolved=1 AND src_file_id=?").get(f.id).c;
    lines.push(`# ไฟล์ ${f.path}  (${f.lang}${f.is_test ? ', test' : ''}) — symbol ${syms.length} · import ${imports} · ถูกพึ่งพาโดยตรง ${deps.size - 1} ไฟล์`);
    if (!src) lines.push('(อ่านไฟล์ไม่ได้)');
    else {
      lines.push('```');
      for (const l of src.lines) lines.push(`${String(l.n).padStart(5)}| ${l.text}`);
      lines.push('```');
      if (to < src.total) lines.push(`… แสดงบรรทัด ${from}-${to} จาก ${src.total} (ใช้ --lines a-b)`);
    }
    lines.push('symbols:', ...cap(syms, num(opts.limit, 40), (s) => `  ${f.path}:${s.line}  ${s.kind} ${s.qname}`));
    json = { file: f.path, from, to, total: src?.total, symbols: syms };
  } else if (t.symbols.length) {
    const per = Math.max(3, Math.floor(maxLines / t.symbols.length) - 14);
    json = { symbols: [] };
    if (t.symbols.length > 1) lines.push(`พบ ${t.symbols.length} symbol ที่ชื่อ "${spec}" (ระบุเจาะจงด้วย file:name):`, ...t.symbols.map((s) => `  ${fmtSym(s)}`), '');
    for (const s of t.symbols) {
      const to = Math.min(s.end_line ?? s.line, s.line + per - 1);
      const src = Q.readLines(root, s.path, s.line, to);
      const cs = Q.callers(db, [s.id]); const ce = Q.callees(db, [s.id]);
      lines.push(`# ${fmtSymRange(s)}`, '```');
      if (src) for (const l of src.lines) lines.push(`${String(l.n).padStart(5)}| ${l.text}`);
      if ((s.end_line ?? s.line) > to) lines.push(`      … ตัด (ใช้ --max-lines หรือ node ไฟล์ --lines)`);
      lines.push('```', `callers (${cs.length}):`, ...(cs.length ? cap(cs, num(opts.limit, 15), callerLine) : ['  -']));
      lines.push(`callees (${ce.resolved.length}):`, ...(ce.resolved.length ? cap(ce.resolved, num(opts.limit, 15), calleeLine) : ['  -']));
      if (ce.unresolved.length) lines.push(`unresolved (${ce.unresolved.length}):`, ...cap(ce.unresolved, 8, (u) => `  บรรทัด ${u.line}  ${u.name}  [${u.reason}]`));
      lines.push('');
      json.symbols.push({ symbol: s, callers: cs, callees: ce.resolved, unresolved: ce.unresolved });
    }
  } else {
    closeDb(db);
    return { text: `ไม่พบ symbol หรือไฟล์ชื่อ "${spec}" — ลอง \`explore "${spec}"\``, json: { error: 'not-found', target: spec }, exitCode: 1 };
  }
  closeDb(db);
  while (lines.length && lines[lines.length - 1] === '') lines.pop();
  // --max-lines จำกัด output ทั้งหมดของ node (รวมรายชื่อ symbol/callers/callees) ไม่ใช่แค่ source
  const text = lines.length > maxLines
    ? capOutput(lines, maxLines, `… ตัดผลตาม --max-lines ${maxLines} (เหลืออีก ${lines.length - (maxLines - 2)} บรรทัด) — เพิ่ม --max-lines หรือใช้ --json`).join('\n')
    : lines.join('\n');
  return { text, json };
}

// ---------------------------------------------------------------- callers / callees / impact
function symTargets(db, root, spec, kindLabel) {
  if (!spec) die(`ใช้: lunggraph ${kindLabel} <symbol>`);
  const t = Q.resolveTargets(db, spec, root);
  return t;
}

function _cmdCallers(opts, pos) {
  const spec = pos.join(' ').trim();
  const { db, root } = open(opts);
  const t = symTargets(db, root, spec, 'callers');
  if (!t.symbols.length) { closeDb(db); return { text: `ไม่พบ symbol "${spec}"`, json: { error: 'not-found' }, exitCode: 1 }; }
  const cs = Q.callers(db, t.symbols.map((s) => s.id), { minConf: num(opts['min-conf'], 0), limit: 5000 });
  const lines = [];
  if (t.symbols.length > 1) lines.push(`(พบ ${t.symbols.length} symbol ชื่อนี้ รวมผลทั้งหมด)`, ...t.symbols.map((s) => `  ${fmtSym(s)}`));
  lines.push(`callers ของ ${spec}: ${cs.length}`, ...cap(cs, num(opts.limit, 50), callerLine));
  closeDb(db);
  return { text: lines.join('\n'), json: { targets: t.symbols, callers: cs } };
}

function _cmdCallees(opts, pos) {
  const spec = pos.join(' ').trim();
  const { db, root } = open(opts);
  const t = symTargets(db, root, spec, 'callees');
  if (!t.symbols.length) { closeDb(db); return { text: `ไม่พบ symbol "${spec}"`, json: { error: 'not-found' }, exitCode: 1 }; }
  const ce = Q.callees(db, t.symbols.map((s) => s.id), { minConf: num(opts['min-conf'], 0), limit: 5000 });
  const lines = [];
  if (t.symbols.length > 1) lines.push(`(พบ ${t.symbols.length} symbol ชื่อนี้ รวมผลทั้งหมด)`, ...t.symbols.map((s) => `  ${fmtSym(s)}`));
  lines.push(`callees ของ ${spec}: ${ce.resolved.length}`, ...cap(ce.resolved, num(opts.limit, 50), calleeLine));
  if (ce.unresolved.length) lines.push(`unresolved: ${ce.unresolved.length}`, ...cap(ce.unresolved, 10, (u) => `  บรรทัด ${u.line}  ${u.name}  [${u.reason}]`));
  closeDb(db);
  return { text: lines.join('\n'), json: { targets: t.symbols, callees: ce.resolved, unresolved: ce.unresolved } };
}

function _cmdImpact(opts, pos) {
  const spec = pos.join(' ').trim();
  if (!spec) die('ใช้: lunggraph impact <symbol|file> [--depth N]');
  const { db, root } = open(opts);
  const depth = num(opts.depth, 3);
  const minConf = num(opts['min-conf'], DEFAULT_MIN_CONF); // default 0.8: ไม่นับ edge ที่เป็น heuristic
  const t = Q.resolveTargets(db, spec, root);
  const lines = [];
  let json;
  if (t.file) {
    const dist = Q.dependentsOf(db, [t.file.id], depth, minConf);
    const paths = new Map(db.prepare('SELECT id,path,is_test FROM files').all().map((f) => [f.id, f]));
    const rows = [...dist.entries()].filter(([id]) => id !== t.file.id).map(([id, d]) => ({ path: paths.get(id).path, depth: d, isTest: !!paths.get(id).is_test })).sort((a, b) => a.depth - b.depth || (a.path < b.path ? -1 : 1));
    lines.push(`impact ของไฟล์ ${t.file.path} (depth ≤ ${depth}): ไฟล์ที่ได้รับผลกระทบ ${rows.length} (test ${rows.filter((r) => r.isTest).length})`);
    lines.push(...cap(rows, num(opts.limit, 60), (r) => `  d${r.depth}  ${r.path}${r.isTest ? '  [test]' : ''}`));
    json = { target: t.file.path, depth, files: rows };
  } else if (t.symbols.length) {
    const imp = Q.impactOfSymbols(db, t.symbols.map((s) => s.id), depth, minConf);
    if (t.symbols.length > 1) lines.push(`(พบ ${t.symbols.length} symbol ชื่อนี้ รวมผลทั้งหมด)`, ...t.symbols.map((s) => `  ${fmtSym(s)}`));
    const files = [...new Set(t.symbols.map((s) => s.path))];
    const tests = Q.affected(db, root, files, { minConf }).matched.map((f) => f.path);
    lines.push(`impact ของ ${spec} (depth ≤ ${depth}): symbol ${imp.symbols.length} · module-level ${imp.moduleFiles.length} · ${imp.fileIds.length} ไฟล์ · test ที่เกี่ยวข้อง ${tests.length}`);
    lines.push(...cap(imp.symbols, num(opts.limit, 60), (s) => `  d${s.depth}  ${loc(s.path, s.line)}  ${s.qname}`));
    if (imp.moduleFiles.length) lines.push('เรียกจากระดับ module:', ...cap(imp.moduleFiles, 20, (m) => `  d${m.depth}  ${m.path}`));
    if (tests.length) lines.push('test (ผ่าน import):', ...cap(tests, 20, (p) => `  ${p}`));
    json = { targets: t.symbols, depth, minConf, symbols: imp.symbols, moduleFiles: imp.moduleFiles, files: imp.fileIds, tests };
  } else { closeDb(db); return { text: `ไม่พบ symbol หรือไฟล์ "${spec}"`, json: { error: 'not-found' }, exitCode: 1 }; }
  closeDb(db);
  return { text: lines.join('\n'), json };
}

// ---------------------------------------------------------------- affected / cycles
function _cmdAffected(opts, pos) {
  let files = [...pos];
  if (opts.stdin) {
    let data = ''; try { data = fs.readFileSync(0, 'utf8'); } catch { /* ไม่มี stdin */ }
    files.push(...data.split(/\r?\n/).map((s) => s.trim()).filter(Boolean));
  }
  if (!files.length) die('ใช้: lunggraph affected <ไฟล์...> [--stdin] [--filter <glob>]');
  const { db, root } = open(opts);
  const minConf = num(opts['min-conf'], DEFAULT_MIN_CONF);
  const r = Q.affected(db, root, files, { filter: opts.filter ?? null, depth: num(opts.depth, Infinity), minConf });
  const stale = staleLine(db, root, opts);
  closeDb(db);
  const limit = opts.limit === undefined ? 500 : Number(opts.limit); if (!Number.isInteger(limit) || limit < 1) die('--limit ต้องเป็นจำนวนเต็ม ≥ 1', 2); // เพดานจำนวนไฟล์ที่แสดง (MCP default 100) — ส่วนที่ถูกตัดแจ้งทาง stderr เพื่อไม่ปน output ที่ pipe ต่อ
  const shown = r.matched.slice(0, limit);
  const truncated = r.matched.length - shown.length;
  const text = shown.map((f) => f.path).join('\n');
  const err = [];
  if (truncated > 0) err.push(`… ตัดผล: แสดง ${shown.length} จาก ${r.matched.length} ไฟล์ (อีก ${truncated} — เพิ่ม --limit)`);
  if (r.missing.length) err.push(`⚠ ไม่พบในดัชนี: ${r.missing.join(', ')}`);
  // ไม่พบ seed เลยสักไฟล์ = ผลไม่มีความหมาย (อาจพิมพ์ path ผิด/ยังไม่ sync) → exit 1; ถ้าพบบางไฟล์ ยังคง exit 0 ตามเดิม
  const noSeed = r.seeds.length === 0;
  if (noSeed) err.push('ไม่พบไฟล์ที่ระบุในดัชนีเลย — ตรวจ path หรือรัน `lunggraph sync`');
  if (stale) err.push(stale);
  return { text, stderr: err.join('\n'), exitCode: noSeed ? 1 : 0, json: { seeds: r.seeds, missing: r.missing, minConf, filter: opts.filter ?? 'auto-test', affected: shown.map((f) => f.path), total: r.matched.length, truncated, dependents: r.dependents.slice(0, limit), dependentsTotal: r.dependents.length, stale: !!stale } };
}

function _cmdCycles(opts) {
  const { db } = open(opts);
  const level = opts.level ?? 'file';
  if (!['file', 'symbol'].includes(level)) die('--level ต้องเป็น file หรือ symbol');
  const cs = Q.cycles(db, level);
  closeDb(db);
  const limit = opts.limit === undefined ? 20 : Number(opts.limit); if (!Number.isInteger(limit) || limit < 1) die('--limit ต้องเป็นจำนวนเต็ม ≥ 1', 2); const perGroup = 30; // เพดาน: จำนวนกลุ่มที่แสดง + สมาชิกต่อกลุ่ม
  const shownGroups = cs.slice(0, limit);
  const lines = cs.length
    ? [`พบวงจร (cycle) ${cs.length} กลุ่ม [${level}]${cs.length > shownGroups.length ? ` — แสดง ${shownGroups.length} กลุ่มแรก` : ''}:`,
      ...shownGroups.flatMap((c, i) => [`  #${i + 1} (${c.length} รายการ)`, ...c.slice(0, perGroup).map((p) => `    - ${p}`),
        ...(c.length > perGroup ? [`    … อีก ${c.length - perGroup} รายการ`] : [])]),
      ...(cs.length > shownGroups.length ? [`… ตัดผล: อีก ${cs.length - shownGroups.length} กลุ่ม (เพิ่ม --limit)`] : [])]
    : [`ไม่พบ cycle [${level}]`];
  return { text: lines.join('\n'), json: { level, count: cs.length, truncatedGroups: cs.length - shownGroups.length, cycles: shownGroups.map((c) => c.slice(0, perGroup)) }, exitCode: cs.length ? 1 : 0 };
}

// ---------------------------------------------------------------- export / diff
const EXPORT_FORMATS = ['mermaid', 'graphml', 'json'];
function posInt(v, d, name) { if (v === undefined) return d; const n = Number(v); if (!Number.isInteger(n) || n < 1) die(`--${name} ต้องเป็นจำนวนเต็ม ≥ 1`, 2); return n; }

function _cmdExport(opts, pos) {
  const format = opts.format ?? 'mermaid';
  if (!EXPORT_FORMATS.includes(format)) die(`--format ต้องเป็น ${EXPORT_FORMATS.join(' | ')}`, 2);
  const level = opts.level ?? null;
  if (level && !['file', 'symbol'].includes(level)) die('--level ต้องเป็น file หรือ symbol', 2);
  const limit = posInt(opts.limit, 200, 'limit'); const depth = posInt(opts.depth, 2, 'depth');
  const { db, root } = open(opts);
  const target = pos.join(' ').trim() || null;
  const g = buildGraph(db, root, { target, level, depth, limit, minConf: num(opts['min-conf'], 0) });
  closeDb(db);
  if (g.error) return { text: `ไม่พบ symbol หรือไฟล์ "${target}"`, json: g, exitCode: 1 };
  const body = format === 'mermaid' ? toMermaid(g) : format === 'graphml' ? toGraphML(g) : toJson(g);
  const note = g.truncatedNodes > 0 ? `ตัดผล: แสดง ${g.nodes.length} โหนด (ยังมีอีก ${g.truncatedNodes}) — เพิ่ม --limit` : null;
  if (opts.out) {
    const outFile = path.resolve(String(opts.out));
    fs.mkdirSync(path.dirname(outFile), { recursive: true });
    fs.writeFileSync(outFile, body + '\n', 'utf8');
    return { text: `✅ export ${format} (${g.level}) → ${outFile}\nโหนด ${g.nodes.length} · edge ${g.edges.length}${note ? '\n⚠ ' + note : ''}`, json: { ...g, out: outFile, format } };
  }
  return { text: body, stderr: note ? '⚠ ' + note : '', json: g };
}

function _cmdDiff(opts) {
  if (!opts.old || !opts.new) die('ใช้: lunggraph diff --old <db เก่า> --new <db ใหม่> [--limit N]', 2);
  const oldFile = path.resolve(String(opts.old)); const newFile = path.resolve(String(opts.new));
  const a = openDb(oldFile); (opts._dbs ??= []).push(a);
  const b = openDb(newFile); opts._dbs.push(b);
  const d = diffGraphs(a, b);
  const limit = posInt(opts.limit, 20, 'limit');
  const sec = (title, arr, fmt = (x) => x) => [`${title}: ${arr.length}`, ...arr.slice(0, limit).map((x) => '  ' + fmt(x)), ...(arr.length > limit ? [`  … อีก ${arr.length - limit} (เพิ่ม --limit)`] : [])];
  const lines = [`diff index: เก่า ${oldFile} → ใหม่ ${newFile}`,
    `รวม: ไฟล์ ${d.totals.old.files}→${d.totals.new.files} · symbol ${d.totals.old.symbols}→${d.totals.new.symbols} · edge(resolved) ${d.totals.old.edges}→${d.totals.new.edges} · symbol ที่ย้ายบรรทัด ${d.symbols.moved}`,
    ...sec('ไฟล์ที่เพิ่ม', d.files.added), ...sec('ไฟล์ที่ลบ', d.files.removed),
    ...sec('symbol ที่เพิ่ม', d.symbols.added), ...sec('symbol ที่ลบ', d.symbols.removed),
    ...sec('edge ที่เพิ่ม', d.edges.added), ...sec('edge ที่ลบ', d.edges.removed),
    ...sec('edge ที่ confidence/reason เปลี่ยน', d.edges.changed, (x) => `${x.key}  ${x.old.reason}(${x.old.confidence}) → ${x.new.reason}(${x.new.confidence})`)];
  const changed = d.files.added.length + d.files.removed.length + d.symbols.added.length + d.symbols.removed.length + d.edges.added.length + d.edges.removed.length + d.edges.changed.length;
  return { text: lines.join('\n'), json: d, exitCode: changed ? 1 : 0 };
}

// รายการโปรเจกต์ที่ MCP/CLI รู้จัก (default จาก --db/LUNGGRAPH_DB + registry ใน .cache/projects.json)
function _cmdProjects(opts) {
  const dbFile = resolveDbPath({ db: opts.db, root: opts.root });
  const rootOpt = opts.root ? path.resolve(opts.root) : null;
  return { text: formatProjects({ defaultDb: dbFile, defaultRoot: rootOpt }), json: { defaultDb: dbFile, ...loadRegistry() } };
}

// ทุกคำสั่งปิด DB ใน finally เสมอ (error/die/ชนล็อกกลางทางก็ไม่ปล่อย handle รั่ว)
const guard = (fn) => (opts, pos) => {
  try { return fn(opts, pos); } finally { for (const d of opts._dbs ?? []) closeDb(d); opts._dbs = []; }
};
export const cmdInit = guard(_cmdInit);
export const cmdSync = guard(_cmdSync);
export const cmdStatus = guard(_cmdStatus);
export const cmdExplore = guard(_cmdExplore);
export const cmdNode = guard(_cmdNode);
export const cmdCallers = guard(_cmdCallers);
export const cmdCallees = guard(_cmdCallees);
export const cmdImpact = guard(_cmdImpact);
export const cmdAffected = guard(_cmdAffected);
export const cmdCycles = guard(_cmdCycles);
export const cmdExport = guard(_cmdExport);
export const cmdDiff = guard(_cmdDiff);
export const cmdProjects = _cmdProjects;
