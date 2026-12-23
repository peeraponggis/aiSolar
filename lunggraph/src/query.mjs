// ฟังก์ชันค้น/วิเคราะห์กราฟ (คืนข้อมูลดิบ ไม่จัดรูปแบบ)
import fs from 'node:fs';
import path from 'node:path';
import { matchGlob, toPosix } from './util.mjs';
import { projectRoot } from './sync.mjs';

const SYM_SELECT = 'SELECT s.id,s.name,s.qname,s.kind,s.line,s.end_line,s.exported,s.parent_id,s.file_id,f.path FROM symbols s JOIN files f ON f.id=s.file_id';

export function fileByPath(db, spec, root) {
  let p = toPosix(spec).replace(/^\.\//, '');
  if (root && path.isAbsolute(spec)) {
    const rel = toPosix(path.relative(root, spec));
    if (!rel.startsWith('..')) p = rel;
  }
  let f = db.prepare('SELECT * FROM files WHERE path=?').get(p);
  if (f) return f;
  const all = db.prepare('SELECT * FROM files WHERE path LIKE ? ESCAPE \'\\\'').all('%/' + p.replace(/[%_\\]/g, '\\$&'));
  return all.length === 1 ? all[0] : null;
}

/** แปลง spec (ชื่อ symbol / Class.method / file:name / path ไฟล์) เป็นรายการ symbol + ไฟล์ */
export function resolveTargets(db, spec, root) {
  const out = { symbols: [], file: null };
  const colon = spec.lastIndexOf(':');
  if (colon > 1) {
    const f = fileByPath(db, spec.slice(0, colon), root);
    if (f) {
      const nm = spec.slice(colon + 1);
      out.symbols = db.prepare(`${SYM_SELECT} WHERE s.file_id=? AND (s.name=? OR s.qname=?) ORDER BY s.line`).all(f.id, nm, nm);
      if (out.symbols.length) return out;
    }
  }
  const f = fileByPath(db, spec, root);
  if (f) { out.file = f; return out; }
  out.symbols = db.prepare(`${SYM_SELECT} WHERE s.qname=? OR s.name=? ORDER BY (s.qname=?) DESC, s.exported DESC, f.path, s.line`).all(spec, spec, spec);
  if (!out.symbols.length) out.symbols = db.prepare(`${SYM_SELECT} WHERE lower(s.qname)=lower(?) OR lower(s.name)=lower(?) ORDER BY f.path, s.line`).all(spec, spec);
  return out;
}

export function search(db, query, limit = 8) {
  const exact = db.prepare(`${SYM_SELECT} WHERE s.name=? OR s.qname=? ORDER BY s.exported DESC, f.path LIMIT ?`).all(query.trim(), query.trim(), limit);
  const seen = new Set(exact.map((r) => r.id));
  const toks = [...new Set(query.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((t) => t.length > 0))];
  const rows = [...exact.map((r) => ({ ...r, match: 'exact' }))];
  if (toks.length) {
    const run = (joiner, tag) => {
      const q = toks.map((t) => `"${t.replace(/"/g, '')}"*`).join(joiner);
      try {
        const r = db.prepare(`SELECT s.id,s.name,s.qname,s.kind,s.line,s.end_line,s.exported,s.parent_id,s.file_id,f.path, bm25(symbols_fts,10.0,6.0,1.0) AS score
          FROM symbols_fts JOIN symbols s ON s.id=symbols_fts.rowid JOIN files f ON f.id=s.file_id
          WHERE symbols_fts MATCH ? ORDER BY score LIMIT ?`).all(q, limit * 3);
        for (const x of r) if (!seen.has(x.id) && rows.length < limit * 3) { seen.add(x.id); rows.push({ ...x, match: tag }); }
      } catch { /* query ไม่ถูกต้อง -> ข้าม */ }
    };
    run(' AND ', 'fts-and');
    if (rows.length < limit) run(' OR ', 'fts-or');
  }
  // จัดอันดับ: exact ก่อน, ไฟล์ที่ไม่ใช่ test ก่อน (ถ้าคะแนนใกล้เคียง), function/class/method ก่อน variable
  const rank = (r) => (r.match === 'exact' ? 0 : r.match === 'fts-and' ? 1 : 2) * 10 + (r.kind === 'variable' ? 3 : 0);
  rows.sort((a, b) => rank(a) - rank(b));
  return rows.slice(0, limit);
}

export function callers(db, symIds, { minConf = 0, limit = 200 } = {}) {
  if (!symIds.length) return [];
  const ph = symIds.map(() => '?').join(',');
  return db.prepare(`SELECT e.line, e.confidence, e.reason, e.src_file_id, e.src_symbol_id, e.dst_symbol_id, f.path AS src_path, s.qname AS src_qname, s.kind AS src_kind, s.line AS src_line
    FROM edges e JOIN files f ON f.id=e.src_file_id LEFT JOIN symbols s ON s.id=e.src_symbol_id
    WHERE e.kind IN ('call','ref') AND e.resolved=1 AND e.dst_symbol_id IN (${ph}) AND e.confidence>=? ORDER BY f.path, e.line LIMIT ?`).all(...symIds, minConf, limit);
}

export function callees(db, symIds, { minConf = 0, limit = 200 } = {}) {
  if (!symIds.length) return { resolved: [], unresolved: [] };
  const ph = symIds.map(() => '?').join(',');
  const resolved = db.prepare(`SELECT e.line, e.confidence, e.reason, e.dst_symbol_id, d.qname AS dst_qname, d.kind AS dst_kind, d.line AS dst_line, f.path AS dst_path
    FROM edges e JOIN symbols d ON d.id=e.dst_symbol_id JOIN files f ON f.id=d.file_id
    WHERE e.kind IN ('call','ref') AND e.resolved=1 AND e.src_symbol_id IN (${ph}) AND e.confidence>=? ORDER BY e.line LIMIT ?`).all(...symIds, minConf, limit);
  const unresolved = db.prepare(`SELECT e.line, e.name, e.reason FROM edges e WHERE e.kind IN ('call','ref') AND e.resolved=0 AND e.src_symbol_id IN (${ph}) ORDER BY e.line LIMIT ?`).all(...symIds, limit);
  return { resolved, unresolved };
}

/** impact: BFS ย้อนตาม call edges (ผู้เรียกทางตรง/ทางอ้อม) */
export function impactOfSymbols(db, symIds, depth = 3, minConf = 0.8) {
  const visited = new Map(); // symId -> {depth}
  const modules = new Map(); // fileId -> {path, depth}
  let frontier = [...symIds]; const seeds = new Set(symIds);
  const q = db.prepare(`SELECT e.src_symbol_id, e.src_file_id FROM edges e WHERE e.kind IN ('call','ref') AND e.resolved=1 AND e.dst_symbol_id=? AND e.confidence>=?`);
  for (let d = 1; d <= depth && frontier.length; d++) {
    const next = [];
    for (const id of frontier) {
      for (const r of q.all(id, minConf)) {
        if (r.src_symbol_id == null) { if (!modules.has(r.src_file_id)) modules.set(r.src_file_id, { fileId: r.src_file_id, depth: d }); continue; }
        if (seeds.has(r.src_symbol_id) || visited.has(r.src_symbol_id)) continue;
        visited.set(r.src_symbol_id, { depth: d }); next.push(r.src_symbol_id);
      }
    }
    frontier = next;
  }
  const symbols = [];
  for (const [id, v] of visited) {
    const s = db.prepare(`${SYM_SELECT} WHERE s.id=?`).get(id);
    symbols.push({ ...s, depth: v.depth });
  }
  symbols.sort((a, b) => a.depth - b.depth || (a.path < b.path ? -1 : 1) || a.line - b.line);
  const moduleFiles = [...modules.values()].map((m) => ({ ...m, path: db.prepare('SELECT path FROM files WHERE id=?').get(m.fileId).path }));
  const files = new Set([...symbols.map((s) => s.file_id), ...moduleFiles.map((m) => m.fileId)]);
  return { symbols, moduleFiles, fileIds: [...files] };
}

/** กราฟ dependency ระดับไฟล์: dependents[file] = ไฟล์ที่พึ่งพามัน */
function fileDeps(db, { importOnly = false, minConf = 0.8 } = {}) {
  // import edge นับเสมอ; call edge ข้ามไฟล์นับเฉพาะที่ confidence >= minConf (default 0.8 — ไม่นับ heuristic/global-unique)
  const rows = db.prepare(`SELECT DISTINCT src_file_id AS s, dst_file_id AS d FROM edges WHERE resolved=1 AND dst_file_id IS NOT NULL AND src_file_id!=dst_file_id ${importOnly ? "AND kind='import'" : "AND (kind='import' OR confidence>=?)"}`).all(...(importOnly ? [] : [minConf]));
  const rev = new Map(); const fwd = new Map();
  for (const { s, d } of rows) {
    if (!rev.has(d)) rev.set(d, []); rev.get(d).push(s);
    if (!fwd.has(s)) fwd.set(s, []); fwd.get(s).push(d);
  }
  return { rev, fwd };
}

/** ไฟล์ที่พึ่งพา (transitive) ไฟล์ seeds — คืน Map fileId -> depth */
export function dependentsOf(db, seedIds, depth = Infinity, minConf = 0.8) {
  const { rev } = fileDeps(db, { minConf });
  const dist = new Map(seedIds.map((i) => [i, 0]));
  let frontier = [...seedIds];
  for (let d = 1; d <= depth && frontier.length; d++) {
    const next = [];
    for (const id of frontier) for (const p of rev.get(id) ?? []) if (!dist.has(p)) { dist.set(p, d); next.push(p); }
    frontier = next;
  }
  return dist;
}

export function affected(db, root, fileSpecs, { filter = null, depth = Infinity, minConf = 0.8 } = {}) {
  const seeds = []; const missing = [];
  for (const s of fileSpecs) { const f = fileByPath(db, s, root); if (f) seeds.push(f); else missing.push(s); }
  const dist = dependentsOf(db, seeds.map((f) => f.id), depth, minConf);
  const rows = db.prepare('SELECT id,path,is_test FROM files').all();
  const byId = new Map(rows.map((r) => [r.id, r]));
  const all = [...dist.entries()].map(([id, d]) => ({ ...byId.get(id), depth: d })).sort((a, b) => a.depth - b.depth || (a.path < b.path ? -1 : 1));
  const matched = all.filter((f) => (filter ? matchGlob(filter, f.path) : f.is_test));
  return { seeds: seeds.map((f) => f.path), missing, dependents: all, matched };
}

/** Tarjan SCC แบบ iterative (ไม่ใช้ recursion — กราฟลึก/ยาวหลายหมื่นโหนดไม่ทำให้ stack overflow); คืนกลุ่มขนาด > 1 */
export function scc(nodes, adj) {
  let index = 0; const idx = new Map(); const low = new Map(); const onStack = new Set(); const stack = []; const out = [];
  for (const root of nodes) {
    if (idx.has(root)) continue;
    idx.set(root, index); low.set(root, index); index++; stack.push(root); onStack.add(root);
    const work = [[root, 0]]; // [โหนด, ตำแหน่งเพื่อนบ้านถัดไป]
    while (work.length) {
      const top = work[work.length - 1]; const v = top[0]; const nbrs = adj.get(v) ?? [];
      if (top[1] < nbrs.length) {
        const w = nbrs[top[1]++];
        if (!idx.has(w)) { idx.set(w, index); low.set(w, index); index++; stack.push(w); onStack.add(w); work.push([w, 0]); }
        else if (onStack.has(w)) low.set(v, Math.min(low.get(v), idx.get(w)));
      } else {
        work.pop();
        if (work.length) { const p = work[work.length - 1][0]; low.set(p, Math.min(low.get(p), low.get(v))); }
        if (low.get(v) === idx.get(v)) {
          const comp = []; let w;
          do { w = stack.pop(); onStack.delete(w); comp.push(w); } while (w !== v);
          if (comp.length > 1) out.push(comp);
        }
      }
    }
  }
  return out;
}

export function cycles(db, level = 'file') {
  if (level === 'symbol') {
    const rows = db.prepare("SELECT DISTINCT src_symbol_id s, dst_symbol_id d FROM edges WHERE kind='call' AND resolved=1 AND src_symbol_id IS NOT NULL AND dst_symbol_id IS NOT NULL AND src_symbol_id!=dst_symbol_id").all();
    const adj = new Map(); const nodes = new Set();
    for (const { s, d } of rows) { nodes.add(s); nodes.add(d); if (!adj.has(s)) adj.set(s, []); adj.get(s).push(d); }
    return scc(nodes, adj).map((c) => c.map((id) => { const s = db.prepare(`${SYM_SELECT} WHERE s.id=?`).get(id); return `${s.path}:${s.line} ${s.qname}`; }).sort());
  }
  const { fwd } = fileDeps(db, { importOnly: true });
  const nodes = new Set(fwd.keys()); for (const v of fwd.values()) v.forEach((x) => nodes.add(x));
  const paths = new Map(db.prepare('SELECT id,path FROM files').all().map((f) => [f.id, f.path]));
  return scc(nodes, fwd).map((c) => c.map((id) => paths.get(id)).sort()).sort((a, b) => b.length - a.length);
}

export function readLines(root, relPath, from = 1, to = Infinity) {
  let text;
  try { text = fs.readFileSync(path.join(root, relPath), 'utf8'); } catch { return null; }
  const lines = text.split(/\r?\n/);
  const a = Math.max(1, from); const b = Math.min(lines.length, to);
  const out = []; for (let i = a; i <= b; i++) out.push({ n: i, text: lines[i - 1] });
  return { total: lines.length, lines: out };
}

export function statusInfo(db) {
  const n = (sql) => db.prepare(sql).get().c;
  const langs = db.prepare('SELECT lang, COUNT(*) c FROM files GROUP BY lang').all();
  return {
    files: n('SELECT COUNT(*) c FROM files'),
    languages: Object.fromEntries(langs.map((l) => [l.lang, l.c])),
    symbols: n('SELECT COUNT(*) c FROM symbols'),
    edges: n('SELECT COUNT(*) c FROM edges'),
    importEdges: n("SELECT COUNT(*) c FROM edges WHERE kind='import' AND resolved=1"),
    unresolvedImports: n("SELECT COUNT(*) c FROM edges WHERE kind='import' AND resolved=0"),
    callEdgesResolved: n("SELECT COUNT(*) c FROM edges WHERE kind='call' AND resolved=1"),
    callEdgesUnresolved: n("SELECT COUNT(*) c FROM edges WHERE kind='call' AND resolved=0"),
    callsRaw: n('SELECT COUNT(*) c FROM calls'),
    // call ที่ไม่เกิด edge (ไม่ใช่ unresolved edge) แยกสาเหตุ: local / external-package / common-method / unknown-receiver / typed-non-project ฯลฯ
    callUnknown: callUnknownInfo(db),
    refEdgesResolved: n("SELECT COUNT(*) c FROM edges WHERE kind='ref' AND resolved=1"),
    refEdgesUnresolved: n("SELECT COUNT(*) c FROM edges WHERE kind='ref' AND resolved=0"),
    typedReceiverEdges: n("SELECT COUNT(*) c FROM edges WHERE kind='call' AND reason IN ('jsdoc-type','ts-type','local-new','return-type','py-annotation','py-new','jsdoc-type-union','ts-type-union','local-new-union','return-type-union','py-annotation-union','py-new-union')"),
    filesPyPending: n("SELECT COUNT(*) c FROM files WHERE error LIKE 'py-unavailable:%'"),
    filesWithParseErrors: n("SELECT COUNT(*) c FROM files WHERE parse_errors>0 OR (error IS NOT NULL AND error NOT LIKE 'py-unavailable:%')"),
  };
}

function callUnknownInfo(db) {
  try {
    const r = db.prepare("SELECT value FROM meta WHERE key='call_unknown'").get();
    const j = r ? JSON.parse(r.value) : null;
    return j && typeof j === 'object' && j.byReason ? j : { total: 0, byReason: {} };
  } catch { return { total: 0, byReason: {} }; }
}

export { projectRoot };
